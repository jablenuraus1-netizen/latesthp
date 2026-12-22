import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit2,
  List,
  Plus,
  Search,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import {
  appointmentStatusTone,
  fmtCurrency,
  fmtDateOnly,
  fmtDateTime,
  fmtDoctorName,
  fmtEnum,
  getDoctorVisitFee,
  sortByNameAsc,
} from '../../lib/utils';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal, downloadAuthFile } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { Avatar } from '../../components/ui/Avatar';
import { useLanguage } from '../../i18n/LanguageContext';

const STATUS_OPTIONS = [
  'SCHEDULED',
  'CONFIRMED',
  'CHECKED_IN',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW',
];

const NEXT_STATUS: Record<string, string[]> = {
  SCHEDULED: ['CONFIRMED', 'CHECKED_IN', 'NO_SHOW', 'CANCELLED'],
  CONFIRMED: ['CHECKED_IN', 'NO_SHOW', 'CANCELLED'],
  CHECKED_IN: ['IN_PROGRESS', 'NO_SHOW', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED'],
};

const CLINICAL_DOCTOR_RE = /doctor|dr\.|physician|surgeon|consultant|cardiolog|neurolog|pediatr|orthop|gynecol|dermat|radiolog|anesthes|oncolog|pulmon|gastro/i;

function toLocalDateTimeInput(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function AppointmentsPage() {
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();
  const { t, tn, isBn } = useLanguage();
  const preDoctorId = searchParams.get('doctorId') || '';

  const preNew = searchParams.get('new') === '1';

  const [view, setView] = useState<'list' | 'calendar'>('list');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [doctorFilter, setDoctorFilter] = useState(preDoctorId);
  const [dateFilter, setDateFilter] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const [open, setOpen] = useState(Boolean(preDoctorId || preNew));
  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setEditing(null);
      setOpen(true);
    }
  }, [searchParams]);
  const [editing, setEditing] = useState<any | null>(null);
  const [err, setErr] = useState('');
  const [form, setForm] = useState({
    patientId: '',
    doctorId: preDoctorId,
    scheduledAt: '',
    durationMin: '30',
    reason: '',
    visitType: 'OPD',
  });
  const [conflict, setConflict] = useState<{
    doctorOverlap: {
      id: string;
      patientName: string;
      patientCode: string;
      doctorName: string;
      scheduledAt: string;
      durationMin: number;
    } | null;
    samePatientSameDay: {
      id: string;
      patientName: string;
      patientCode: string;
      doctorName: string;
      scheduledAt: string;
    } | null;
  }>({ doctorOverlap: null, samePatientSameDay: null });

  const { data: items = [], isLoading } = useQuery<any[]>({
    queryKey: ['appointments', search, statusFilter, doctorFilter, dateFilter],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (statusFilter) qs.set('status', statusFilter);
      if (doctorFilter) qs.set('doctorId', doctorFilter);
      if (dateFilter) qs.set('date', dateFilter);
      const q = qs.toString();
      return apiFetch(`/appointments${q ? `?${q}` : ''}`);
    },
  });

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, doctorFilter, dateFilter]);

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedItems = useMemo(
    () => items.slice((safePage - 1) * pageSize, safePage * pageSize),
    [items, safePage, pageSize],
  );

  const { data: patients = [] } = useQuery<any[]>({
    queryKey: ['patients-min'],
    queryFn: async () => {
      const r = await apiFetch<any>('/patients?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const { data: employees = [] } = useQuery<any[]>({
    queryKey: ['employees-min'],
    queryFn: async () => {
      const r = await apiFetch<any>('/employees?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const sortedPatients = useMemo(
    () => sortByNameAsc(patients, (p: any) => `${p.firstName ?? ''} ${p.lastName ?? ''}`),
    [patients],
  );

  const doctors = useMemo(() => {
    const matched = employees.filter((e: any) => {
      const deptName = String(e.department?.name ?? '');
      if (/administration|hr|human resource|finance|billing|it\b/i.test(deptName)) return false;
      return (
        CLINICAL_DOCTOR_RE.test(String(e.designation ?? '')) ||
        CLINICAL_DOCTOR_RE.test(String(e.specialization ?? '')) ||
        /^dr\.?\s/i.test(String(e.firstName ?? ''))
      );
    });
    const list = matched.length > 0 ? matched : employees;
    return sortByNameAsc(list, (d: any) => fmtDoctorName(d));
  }, [employees]);

  const selectedDoctor = useMemo(
    () => doctors.find((d: any) => d.id === form.doctorId) ?? null,
    [doctors, form.doctorId],
  );
  const activeVisitFee = useMemo(
    () => getDoctorVisitFee(selectedDoctor, form.visitType),
    [selectedDoctor, form.visitType],
  );

  const sortedStatusOptions = useMemo(
    () => sortByNameAsc([...STATUS_OPTIONS], (s) => fmtEnum(s)),
    [],
  );

  const groupedByDate = useMemo(() => {
    const map = new Map<string, any[]>();
    const sorted = [...items].sort(
      (a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime(),
    );
    for (const a of sorted) {
      const key = String(a.scheduledAt).slice(0, 10);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(a);
    }
    return Array.from(map.entries());
  }, [items]);

  useEffect(() => {
    if (!open || !form.doctorId || !form.scheduledAt) {
      setConflict({ doctorOverlap: null, samePatientSameDay: null });
      return;
    }
    const parsed = new Date(form.scheduledAt);
    if (Number.isNaN(parsed.getTime())) {
      setConflict({ doctorOverlap: null, samePatientSameDay: null });
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({
          doctorId: form.doctorId,
          scheduledAt: parsed.toISOString(),
          durationMin: String(Number(form.durationMin || 30)),
        });
        if (form.patientId) qs.set('patientId', form.patientId);
        if (editing?.id) qs.set('excludeId', editing.id);
        const res = await apiFetch<any>(`/appointments/check-conflict?${qs.toString()}`);
        setConflict({
          doctorOverlap: res?.doctorOverlap ?? null,
          samePatientSameDay: res?.samePatientSameDay ?? null,
        });
      } catch {
        setConflict({ doctorOverlap: null, samePatientSameDay: null });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [open, form.doctorId, form.patientId, form.scheduledAt, form.durationMin, editing?.id]);

  const openBook = () => {
    setEditing(null);
    setErr('');
    setConflict({ doctorOverlap: null, samePatientSameDay: null });
    setForm({ patientId: '', doctorId: preDoctorId || '', scheduledAt: '', durationMin: '30', reason: '', visitType: 'OPD' });
    setOpen(true);
  };

  const openEdit = (a: any) => {
    setEditing(a);
    setErr('');
    setConflict({ doctorOverlap: null, samePatientSameDay: null });
    setForm({
      patientId: a.patientId,
      doctorId: a.doctorId,
      scheduledAt: toLocalDateTimeInput(a.scheduledAt),
      durationMin: String(a.durationMin ?? 30),
      reason: a.reason ?? '',
      visitType: a.visitType ?? 'OPD',
    });
    setOpen(true);
  };

  const saveMut = useMutation({
    mutationFn: () => {
      if (editing) {
        return apiFetch<any>(`/appointments/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            doctorId: form.doctorId,
            scheduledAt: new Date(form.scheduledAt).toISOString(),
            durationMin: Number(form.durationMin || 30),
            visitType: form.visitType,
            reason: form.reason.trim() || null,
          }),
        });
      }
      return apiFetch<any>('/appointments', {
        method: 'POST',
        body: JSON.stringify({
          patientId: form.patientId,
          doctorId: form.doctorId,
          scheduledAt: new Date(form.scheduledAt).toISOString(),
          durationMin: Number(form.durationMin || 30),
          visitType: form.visitType,
          ...(form.reason.trim() ? { reason: form.reason.trim() } : {}),
        }),
      });
    },
    onSuccess: (data: any) => {
      qc.invalidateQueries({ queryKey: ['appointments'] });
      qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
      setOpen(false);
      setEditing(null);
      setErr('');
      setConflict({ doctorOverlap: null, samePatientSameDay: null });
      toast.success(t(editing ? 'Appointment rescheduled' : 'Appointment booked'));
      if (data?.warning) {
        toast.warning(data.warning);
      }
    },
    onError: (e: any) => setErr(e?.message || t('Failed to save appointment')),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/appointments/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ['appointments'] });
      qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
      toast.success(isBn ? `অবস্থা হালনাগাদ হয়েছে: ${fmtEnum(vars.status)}` : `Status updated to ${fmtEnum(vars.status)}`);
    },
    onError: (e: any) => toast.error(e?.message || t('Status transition failed')),
  });

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('');
    setDoctorFilter('');
    setDateFilter('');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Appointments</h1>
          <p className="text-sm text-slate-500">
            Schedule OPD visits, switch calendar/list views, reschedule, export CSV, and manage queue status.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden bg-white dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setView('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium transition ${
                view === 'list'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              List
            </button>
            <button
              type="button"
              onClick={() => setView('calendar')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium transition ${
                view === 'calendar'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <CalendarIcon className="h-3.5 w-3.5" />
              Calendar
            </button>
          </div>
          <Button
            type="button"
            variant="secondary"
            onClick={() => downloadAuthFile('/api/appointments/export/csv', 'appointments-export.csv')}
          >
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
          <Button type="button" onClick={openBook}>
            <Plus className="h-4 w-4" />
            Book Appointment
          </Button>
        </div>
      </div>

      <Card className="p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 items-center">
          <div className="relative lg:col-span-2">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search patient, doctor, code, or reason..."
              className="pl-9"
            />
          </div>
          <Input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filter by date"
          />
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            {sortedStatusOptions.map((st) => (
              <option key={st} value={st}>
                {fmtEnum(st)}
              </option>
            ))}
          </Select>
          <div className="flex items-center gap-2">
            <Select value={doctorFilter} onChange={(e) => setDoctorFilter(e.target.value)}>
              <option value="">All Doctors</option>
              {doctors.map((d: any) => (
                <option key={d.id} value={d.id}>
                  {fmtDoctorName(d)}
                </option>
              ))}
            </Select>
            {(search || statusFilter || doctorFilter || dateFilter) && (
              <button
                type="button"
                onClick={clearFilters}
                className="text-xs font-medium text-emerald-700 hover:underline whitespace-nowrap"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {isLoading ? (
          <p className="text-sm text-slate-500 py-6 text-center">Loading appointments...</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-slate-400 py-8 text-center">No appointments match your current filters.</p>
        ) : view === 'list' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900/60">
                  <th className="px-3 py-2.5">Token</th>
                  <th className="px-3 py-2.5">Patient</th>
                  <th className="px-3 py-2.5">Doctor &amp; Visit Fee</th>
                  <th className="px-3 py-2.5">Scheduled</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody>
                {pagedItems.map((a: any) => {
                  const visitFee = getDoctorVisitFee(a.doctor, a.visitType);
                  return (
                  <tr
                    key={a.id}
                    className="border-b border-slate-100 dark:border-slate-800/60 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-3 py-2.5 font-mono text-xs whitespace-nowrap">{tn(a.queueNumber ?? '—')}</td>
                    <td className="px-3 py-2.5 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <Avatar
                          src={a.patient?.photoUrl}
                          name={a.patient ? `${a.patient.firstName} ${a.patient.lastName}` : 'Patient'}
                          size="xs"
                        />
                        <span>
                          {a.patient ? `${a.patient.firstName} ${a.patient.lastName}` : 'Patient'}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <Avatar
                          src={a.doctor?.avatarUrl}
                          name={a.doctor ? fmtDoctorName(a.doctor) : 'Doctor'}
                          size="xs"
                        />
                        <div>
                          <div className="font-medium text-slate-900 dark:text-white">
                            {a.doctor ? fmtDoctorName(a.doctor) : 'Doctor'}
                          </div>
                          {visitFee > 0 && (
                            <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                              {fmtEnum(a.visitType)} · {fmtCurrency(visitFee, 0)}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-xs text-slate-600 dark:text-slate-300">
                      {fmtDateTime(a.scheduledAt)}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge tone={appointmentStatusTone(a.status)}>{fmtEnum(a.status)}</Badge>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1.5">
                        {!['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(a.status) && (
                          <Button
                            type="button"
                            variant="secondary"
                            className="px-2 py-1 text-xs"
                            onClick={() => openEdit(a)}
                          >
                            <Edit2 className="h-3 w-3" />
                            Reschedule
                          </Button>
                        )}
                        {(NEXT_STATUS[a.status] ?? []).map((st) => (
                          <Button
                            key={st}
                            type="button"
                            variant="secondary"
                            onClick={() => statusMut.mutate({ id: a.id, status: st })}
                            className={`px-2 py-1 text-xs ${
                              st === 'NO_SHOW' || st === 'CANCELLED'
                                ? 'border-rose-200 text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300'
                                : st === 'COMPLETED'
                                ? 'border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-900 dark:text-emerald-300'
                                : ''
                            }`}
                          >
                            {fmtEnum(st)}
                          </Button>
                        ))}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 mt-1 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500">
              <span>
                {t(`Showing ${items.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–${Math.min(safePage * pageSize, items.length)} of ${items.length} appointments`)}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  className="px-2.5 py-1 text-xs"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  {t('Prev')}
                </Button>
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  {t(`Page ${safePage} of ${totalPages}`)}
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  className="px-2.5 py-1 text-xs"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  {t('Next')}
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {groupedByDate.map(([dateKey, dayItems]) => (
              <div
                key={dateKey}
                className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50/40 dark:bg-slate-900/40"
              >
                <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    {fmtDateOnly(`${dateKey}T12:00:00`)}
                  </span>
                  <Badge tone="neutral">{t(`${dayItems.length} visits`)}</Badge>
                </div>
                <div className="p-2.5 space-y-2 max-h-72 overflow-y-auto">
                  {dayItems.map((a: any) => (
                    <div
                      key={a.id}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-slate-500">
                          {new Date(a.scheduledAt).toLocaleTimeString(isBn ? 'bn-BD' : [], { hour: '2-digit', minute: '2-digit' })} · {t('Token')} #{tn(a.queueNumber ?? '—')}
                        </span>
                        <Badge tone={appointmentStatusTone(a.status)}>{fmtEnum(a.status)}</Badge>
                      </div>
                      <div className="flex items-center gap-2">
                        <Avatar
                          src={a.patient?.photoUrl}
                          name={a.patient ? `${a.patient.firstName} ${a.patient.lastName}` : 'Patient'}
                          size="xs"
                        />
                        <p className="font-medium text-slate-900 dark:text-white truncate">
                          {a.patient ? `${a.patient.firstName} ${a.patient.lastName}` : a.patientId}
                        </p>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-slate-500">
                        <span className="inline-flex items-center gap-1.5 truncate">
                          <Avatar
                            src={a.doctor?.avatarUrl}
                            name={a.doctor ? fmtDoctorName(a.doctor) : 'Doctor'}
                            size="xs"
                          />
                          <span className="truncate">{a.doctor ? fmtDoctorName(a.doctor) : a.doctorId}</span>
                        </span>
                        {!['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(a.status) && (
                          <button
                            type="button"
                            onClick={() => openEdit(a)}
                            className="text-emerald-700 hover:underline font-medium"
                          >
                            Edit
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {open && (
        <QuickModal
          title={editing ? 'Edit / Reschedule Appointment' : 'Book Appointment'}
          onClose={() => {
            setOpen(false);
            setEditing(null);
          }}
        >
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              saveMut.mutate();
            }}
          >
            {err && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{err}</span>
              </div>
            )}
            {!err && conflict.doctorOverlap && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  {isBn ? (
                    <>
                      <strong>ডাবল-বুকিং সংঘর্ষ:</strong> {conflict.doctorOverlap.doctorName}-এর ইতিমধ্যে{' '}
                      <strong>{conflict.doctorOverlap.patientName}</strong> ({conflict.doctorOverlap.patientCode})-এর সাথে{' '}
                      {fmtDateTime(conflict.doctorOverlap.scheduledAt)} ({tn(conflict.doctorOverlap.durationMin)} মিনিট) সময়ে অ্যাপয়েন্টমেন্ট রয়েছে। অনুগ্রহ করে ভিন্ন সময় বেছে নিন।
                    </>
                  ) : (
                    <>
                      <strong>Double-booking conflict:</strong> {conflict.doctorOverlap.doctorName} already has an appointment with{' '}
                      <strong>{conflict.doctorOverlap.patientName}</strong> ({conflict.doctorOverlap.patientCode}) at{' '}
                      {fmtDateTime(conflict.doctorOverlap.scheduledAt)} ({conflict.doctorOverlap.durationMin} min). Choose a different time slot.
                    </>
                  )}
                </span>
              </div>
            )}
            {conflict.samePatientSameDay && !conflict.doctorOverlap && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  {isBn ? (
                    <>
                      <strong>একই দিনে ভিজিট বিজ্ঞপ্তি:</strong> {conflict.samePatientSameDay.patientName}-এর ইতিমধ্যে{' '}
                      {conflict.samePatientSameDay.doctorName}-এর সাথে {fmtDateTime(conflict.samePatientSameDay.scheduledAt)} সময়ে একটি অ্যাপয়েন্টমেন্ট রয়েছে।
                    </>
                  ) : (
                    <>
                      <strong>Same-day visit notice:</strong> {conflict.samePatientSameDay.patientName} already has an appointment with{' '}
                      {conflict.samePatientSameDay.doctorName} at {fmtDateTime(conflict.samePatientSameDay.scheduledAt)}.
                    </>
                  )}
                </span>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Patient *</label>
              <SearchableSelect
                required
                disabled={Boolean(editing)}
                value={form.patientId}
                onChange={(val) => setForm({ ...form, patientId: val })}
                placeholder="Select patient..."
                searchPlaceholder="Search patient by name or phone..."
                options={sortedPatients.map((p: any) => ({
                  value: p.id,
                  label: `${p.firstName} ${p.lastName}`,
                  sublabel: p.phone || undefined,
                }))}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Doctor *</label>
              <SearchableSelect
                required
                value={form.doctorId}
                onChange={(val) => setForm({ ...form, doctorId: val })}
                placeholder="Select doctor..."
                searchPlaceholder="Search doctor or specialty..."
                options={doctors.map((d: any) => ({
                  value: d.id,
                  label: fmtDoctorName(d),
                  sublabel: `${d.specialization ?? d.designation ?? ''}${Number(d.consultationFee ?? 0) > 0 ? ` · ${fmtCurrency(getDoctorVisitFee(d, form.visitType), 0)}` : ''}`,
                }))}
              />
            </div>
            {selectedDoctor && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-2 text-xs">
                <div>
                  <span className="text-slate-600 dark:text-slate-300">{t('Visit Fee')} ({fmtEnum(form.visitType)}): </span>
                  <strong className="text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {fmtCurrency(activeVisitFee, 0)}
                  </strong>
                </div>
                {Number(selectedDoctor.followUpFee ?? 0) > 0 && (
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    {t('Initial')}: {fmtCurrency(Number(selectedDoctor.consultationFee ?? 0), 0)} · {t('Follow-Up')}: {fmtCurrency(Number(selectedDoctor.followUpFee ?? 0), 0)}
                  </span>
                )}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Date &amp; Time
                </label>
                <Input
                  required
                  type="datetime-local"
                  value={form.scheduledAt}
                  onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Duration</label>
                <Select
                  value={form.durationMin}
                  onChange={(e) => setForm({ ...form, durationMin: e.target.value })}
                >
                  <option value="15">15 min</option>
                  <option value="20">20 min</option>
                  <option value="30">30 min</option>
                  <option value="45">45 min</option>
                  <option value="60">60 min</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Visit Type</label>
                <Select
                  value={form.visitType}
                  onChange={(e) => setForm({ ...form, visitType: e.target.value })}
                >
                  <option value="EMERGENCY">Emergency</option>
                  <option value="FOLLOW_UP">Follow Up</option>
                  <option value="OPD">OPD</option>
                  <option value="PROCEDURE">Procedure</option>
                  <option value="TELEHEALTH">Telehealth</option>
                </Select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Reason (optional)
              </label>
              <Input
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                placeholder="Follow-up, chest pain, routine check..."
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setOpen(false);
                  setEditing(null);
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saveMut.isPending}>
                {saveMut.isPending ? 'Saving...' : editing ? 'Save Changes' : 'Book'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
