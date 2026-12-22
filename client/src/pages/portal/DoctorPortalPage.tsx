import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  AlertTriangle,
  BedDouble,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  FlaskConical,
  Pill,
  Plus,
  Scan,
  Stethoscope,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import {
  appointmentStatusTone,
  fmtCurrency,
  fmtDateOnly,
  fmtDateTime,
  fmtEnum,
  fmtQueueToken,
  sortByNameAsc,
} from '../../lib/utils';
import { Badge, Button, Card, Input, Select, Skeleton } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { Avatar } from '../../components/ui/Avatar';
import { useLanguage } from '../../i18n/LanguageContext';

type RxDraftItem = {
  medicineId: string;
  medicineName: string;
  dosage: string;
  frequency: string;
  duration: string;
  route: string;
  quantity: number;
};

const ICD10_QUICK = [
  { code: 'I10', label: 'Essential (primary) hypertension' },
  { code: 'E11', label: 'Type 2 diabetes mellitus' },
  { code: 'J06.9', label: 'Acute upper respiratory infection' },
  { code: 'R50.9', label: 'Fever, unspecified' },
  { code: 'R07.9', label: 'Chest pain, unspecified' },
  { code: 'M54.5', label: 'Low back pain' },
];

export function DoctorPortalPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { t, tn, isBn } = useLanguage();
  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [queueFilter, setQueueFilter] = useState<'ACTIVE' | 'ALL'>('ACTIVE');
  const [diagTab, setDiagTab] = useState<'LAB' | 'RADIOLOGY'>('LAB');

  // Quick Modals
  const [rxOpen, setRxOpen] = useState(false);
  const [soapOpen, setSoapOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);

  const [rxForm, setRxForm] = useState<{ patientId: string; notes: string; items: RxDraftItem[] }>({
    patientId: '',
    notes: '',
    items: [{ medicineId: '', medicineName: '', dosage: '500mg', frequency: '1-0-1', duration: '7 days', route: 'ORAL', quantity: 14 }],
  });
  const [soapForm, setSoapForm] = useState({
    patientId: '',
    subjective: '',
    objective: '',
    assessment: '',
    plan: '',
    icd10Code: 'I10',
    icd10Label: 'Essential (primary) hypertension',
    followUpDate: '',
  });
  const [leaveForm, setLeaveForm] = useState({
    leaveType: 'ANNUAL',
    startDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    endDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    reason: '',
  });

  const { data, isLoading, error } = useQuery<any>({
    queryKey: ['portal-doctor', selectedDoctorId],
    queryFn: () => apiFetch(`/portals/doctor${selectedDoctorId ? `?doctorId=${encodeURIComponent(selectedDoctorId)}` : ''}`),
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ['portal-doctor'] });

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/portals/doctor/appointments/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => {
      toast.success(isBn ? 'পরামর্শের সারি হালনাগাদ হয়েছে' : 'Consultation queue updated');
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const ackOrderMut = useMutation({
    mutationFn: (orderId: string) =>
      apiFetch('/portals/doctor/orders/ack', { method: 'PATCH', body: JSON.stringify({ orderId }) }),
    onSuccess: () => {
      toast.success(isBn ? 'ডায়াগনস্টিক ফলাফল পর্যালোচিত চিহ্নিত হয়েছে' : 'Diagnostic result marked reviewed');
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const createRxMut = useMutation({
    mutationFn: () =>
      apiFetch('/prescriptions', {
        method: 'POST',
        body: JSON.stringify({
          patientId: rxForm.patientId,
          doctorId: data?.profile?.id,
          notes: rxForm.notes || undefined,
          items: rxForm.items.map((it) => ({
            ...it,
            medicineId: it.medicineId || null,
            quantity: Number(it.quantity) || 1,
          })),
        }),
      }),
    onSuccess: () => {
      toast.success(isBn ? 'প্রেসক্রিপশন ইস্যু করে ফার্মেসিতে পাঠানো হয়েছে' : 'Prescription issued and sent to Pharmacy');
      setRxOpen(false);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const createSoapMut = useMutation({
    mutationFn: () =>
      apiFetch('/emr', {
        method: 'POST',
        body: JSON.stringify({
          patientId: soapForm.patientId,
          doctorId: data?.profile?.id,
          subjective: soapForm.subjective,
          objective: soapForm.objective,
          assessment: soapForm.assessment,
          plan: soapForm.plan,
          icd10Code: soapForm.icd10Code || undefined,
          icd10Label: soapForm.icd10Label || undefined,
          followUpDate: soapForm.followUpDate || null,
        }),
      }),
    onSuccess: () => {
      toast.success(isBn ? 'SOAP ক্লিনিক্যাল নোট ইএমআরে সংরক্ষিত হয়েছে' : 'SOAP clinical note saved to EMR');
      setSoapOpen(false);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const createLeaveMut = useMutation({
    mutationFn: () =>
      apiFetch('/portals/leave-request', {
        method: 'POST',
        body: JSON.stringify({
          employeeId: data?.profile?.id,
          ...leaveForm,
        }),
      }),
    onSuccess: () => {
      toast.success(isBn ? 'অনুমোদনের জন্য ছুটির আবেদন জমা হয়েছে' : 'Leave request submitted for approval');
      setLeaveOpen(false);
      setLeaveForm((f) => ({ ...f, reason: '' }));
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const filteredQueue = useMemo(() => {
    const list = data?.appointments ?? [];
    if (queueFilter === 'ACTIVE') {
      const active = list.filter((a: any) => !['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(a.status));
      return active.length > 0 ? active : list;
    }
    return list;
  }, [data?.appointments, queueFilter]);

  const openRxFor = (patientId?: string) => {
    const fallbackId = patientId || data?.nextPatient?.patientId || data?.patients?.[0]?.id || '';
    const firstMed = data?.medicines?.[0];
    setRxForm({
      patientId: fallbackId,
      notes: '',
      items: [
        {
          medicineId: firstMed?.id ?? '',
          medicineName: firstMed ? `${firstMed.name} ${firstMed.strength ?? ''}`.trim() : '',
          dosage: firstMed?.strength || '500mg',
          frequency: '1-0-1',
          duration: '7 days',
          route: 'ORAL',
          quantity: 14,
        },
      ],
    });
    setRxOpen(true);
  };

  const openSoapFor = (patientId?: string) => {
    const fallbackId = patientId || data?.nextPatient?.patientId || data?.patients?.[0]?.id || '';
    setSoapForm({
      patientId: fallbackId,
      subjective: '',
      objective: '',
      assessment: '',
      plan: '',
      icd10Code: 'I10',
      icd10Label: 'Essential (primary) hypertension',
      followUpDate: '',
    });
    setSoapOpen(true);
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <Card className="p-6 text-center space-y-3">
        <p className="text-sm font-medium text-rose-600">Unable to load Doctor Portal.</p>
        <p className="text-xs text-slate-500">{error instanceof Error ? error.message : 'Check role permissions.'}</p>
      </Card>
    );
  }

  const profile = data.profile;
  const next = data.nextPatient;
  const nextVital = next?.patient?.vitals?.[0];

  return (
    <div className="space-y-5">
      {/* Physician Profile Header */}
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-[260px] flex-1">
            <Avatar
              src={profile.avatarUrl}
              name={`Dr. ${profile.firstName} ${profile.lastName}`}
              size="xl"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 whitespace-normal break-words">
                  Dr. {profile.firstName} {profile.lastName}
                </h1>
                <Badge tone="emerald">Physician Workspace</Badge>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">
                {profile.designation} · {profile.department}
              </p>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums break-words">
                {profile.licenseNumber ? `${t('License')} ${profile.licenseNumber}` : t('Verified Physician')} · {profile.email}
                {Number(profile.consultationFee ?? 0) > 0 && (
                  <> · <span className="font-semibold text-emerald-700 dark:text-emerald-400">{t('Visit Fee')}: {fmtCurrency(Number(profile.consultationFee), 0)}</span></>
                )}
                {Number(profile.followUpFee ?? 0) > 0 && (
                  <> ({t('Follow-Up')}: {fmtCurrency(Number(profile.followUpFee), 0)})</>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {data.isAdminPreview && data.doctorOptions?.length > 0 && (
              <Select
                aria-label="Preview Doctor Profile"
                className="w-auto min-w-[280px] sm:min-w-[320px] max-w-full text-xs"
                value={selectedDoctorId || profile.id}
                onChange={(e) => setSelectedDoctorId(e.target.value)}
              >
                {sortByNameAsc(data.doctorOptions, (d: any) => d.name ?? '').map((d: any) => (
                  <option key={d.id} value={d.id}>
                    {d.name} · {d.designation}
                  </option>
                ))}
              </Select>
            )}
            <Button variant="secondary" onClick={() => openSoapFor()}>
              <FileText className="h-4 w-4" /> Write SOAP
            </Button>
            <Button onClick={() => openRxFor()}>
              <Pill className="h-4 w-4" /> New Prescription
            </Button>
            <Button variant="secondary" onClick={() => setLeaveOpen(true)}>
              <Calendar className="h-4 w-4" /> Leave Request
            </Button>
          </div>
        </div>
      </Card>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">{t('Active OPD Queue')}</p>
            <p className="text-2xl font-bold tabular-nums mt-1">{tn(data.kpis.activeQueueCount)}</p>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{t(`${data.kpis.todayCount} scheduled today`)}</p>
          </div>
          <div className="h-10 w-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center text-emerald-600">
            <Stethoscope className="h-5 w-5" />
          </div>
        </Card>
        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">{t('Inpatient Rounds')}</p>
            <p className="text-2xl font-bold tabular-nums mt-1">{tn(data.kpis.inpatientsCount)}</p>
            <p className="text-xs text-slate-500 mt-0.5">{t('Active ward admissions')}</p>
          </div>
          <div className="h-10 w-10 rounded-lg bg-blue-50 dark:bg-blue-950/60 flex items-center justify-center text-blue-600">
            <BedDouble className="h-5 w-5" />
          </div>
        </Card>
        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">{t('ICU Escalation Alerts')}</p>
            <p className="text-2xl font-bold tabular-nums mt-1 text-rose-600">{tn(data.kpis.icuAlertsCount)}</p>
            <p className="text-xs text-slate-500 mt-0.5">{t('High NEWS2 / SOFA scores')}</p>
          </div>
          <div className="h-10 w-10 rounded-lg bg-rose-50 dark:bg-rose-950/60 flex items-center justify-center text-rose-600">
            <AlertTriangle className="h-5 w-5" />
          </div>
        </Card>
        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">{t('Results to Review')}</p>
            <p className="text-2xl font-bold tabular-nums mt-1">
              {tn(data.kpis.pendingLabsCount + data.kpis.pendingRadCount)}
            </p>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {t(`${data.kpis.pendingLabsCount} Lab · ${data.kpis.pendingRadCount} Imaging`)}
            </p>
          </div>
          <div className="h-10 w-10 rounded-lg bg-amber-50 dark:bg-amber-950/60 flex items-center justify-center text-amber-600">
            <FlaskConical className="h-5 w-5" />
          </div>
        </Card>
      </div>

      {/* Next Patient Focus + Full-Width Consultation Queue */}
      <div className="grid grid-cols-1 gap-5 items-start">
        {/* Next Patient Card */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Next Patient in Queue</h2>
            {next && <Badge tone={appointmentStatusTone(next.status)}>{fmtEnum(next.status)}</Badge>}
          </div>

          {next ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
              <div className="lg:col-span-4 flex items-center gap-3.5 min-w-0">
                <Avatar
                  src={next.patient?.photoUrl}
                  name={`${next.patient?.firstName ?? ''} ${next.patient?.lastName ?? ''}`}
                  size="lg"
                />
                <div className="min-w-0">
                  <p className="text-base font-bold text-slate-900 dark:text-slate-100 break-words">
                    {next.patient?.firstName} {next.patient?.lastName}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {t('Token')} {fmtQueueToken(next.queueNumber, profile)} · {fmtEnum(next.visitType)}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {t('Blood')} {next.patient?.bloodGroup ?? 'N/A'} · {fmtDateTime(next.scheduledAt)}
                  </p>
                </div>
              </div>

              <div className="lg:col-span-4 rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3 space-y-1.5 text-xs">
                <p className="font-medium text-slate-700 dark:text-slate-200">
                  {isBn ? 'প্রধান সমস্যা:' : 'Chief Complaint:'}{' '}
                  <span className="font-normal text-slate-600 dark:text-slate-300">
                    {next.reason || (isBn ? 'নিয়মিত বহির্বিভাগ পর্যালোচনা' : 'Routine outpatient review')}
                  </span>
                </p>
                {next.patient?.allergies?.length > 0 && (
                  <p className="text-rose-600 dark:text-rose-400 font-medium">
                    {isBn ? 'অ্যালার্জি:' : 'Allergies:'} {next.patient.allergies.map((a: any) => a.allergen).join(', ')}
                  </p>
                )}
                {nextVital && (
                  <p className="text-slate-600 dark:text-slate-300 tabular-nums">
                    {isBn ? 'সর্বশেষ ভাইটালস:' : 'Last Vitals:'} BP {tn(nextVital.bpSystolic ?? '—')}/{tn(nextVital.bpDiastolic ?? '—')} · HR {tn(nextVital.heartRate ?? '—')} · SpO2 {tn(nextVital.spo2 ?? '—')}% · {isBn ? 'তাপমাত্রা' : 'Temp'} {tn(nextVital.temperatureC ?? '—')}°C
                  </p>
                )}
              </div>

              <div className="lg:col-span-4 grid grid-cols-2 gap-2">
                {next.status !== 'IN_PROGRESS' && next.status !== 'COMPLETED' && (
                  <Button
                    onClick={() => statusMut.mutate({ id: next.id, status: 'IN_PROGRESS' })}
                    disabled={statusMut.isPending}
                  >
                    <UserCheck className="h-4 w-4" /> Start Consult
                  </Button>
                )}
                {next.status === 'IN_PROGRESS' && (
                  <Button
                    onClick={() => statusMut.mutate({ id: next.id, status: 'COMPLETED' })}
                    disabled={statusMut.isPending}
                  >
                    <CheckCircle2 className="h-4 w-4" /> Complete Visit
                  </Button>
                )}
                <Button variant="secondary" onClick={() => openRxFor(next.patientId)}>
                  <Pill className="h-4 w-4" /> Prescribe
                </Button>
                <Button variant="secondary" onClick={() => openSoapFor(next.patientId)}>
                  <FileText className="h-4 w-4" /> SOAP Note
                </Button>
                <Button variant="secondary" onClick={() => navigate(`/emr?patientId=${next.patientId}`)}>
                  Open Full EMR
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-500 py-6 text-center">No active consultations in queue.</p>
          )}
        </Card>

        {/* Appointment Queue Table */}
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Consultation Queue</h2>
              <p className="text-xs text-slate-500">Checked-in and upcoming appointments for your clinic</p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setQueueFilter('ACTIVE')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition whitespace-nowrap ${
                  queueFilter === 'ACTIVE'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Active Queue
              </button>
              <button
                type="button"
                onClick={() => setQueueFilter('ALL')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition whitespace-nowrap ${
                  queueFilter === 'ALL'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                All Scheduled
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2 px-2 font-medium whitespace-nowrap">Token</th>
                  <th className="py-2 px-2 font-medium whitespace-nowrap">Patient</th>
                  <th className="py-2 px-2 font-medium whitespace-nowrap">Schedule</th>
                  <th className="py-2 px-2 font-medium whitespace-nowrap">Reason</th>
                  <th className="py-2 px-2 font-medium whitespace-nowrap">Status</th>
                  <th className="py-2 pl-2 pr-1 text-right font-medium whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredQueue.slice(0, 10).map((appt: any) => (
                  <tr key={appt.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-2 font-mono font-semibold tabular-nums whitespace-nowrap">
                      {fmtQueueToken(appt.queueNumber, appt.doctor ?? profile)}
                    </td>
                    <td className="py-2 px-2">
                      <div className="flex items-center gap-2">
                        <Avatar
                          src={appt.patient?.photoUrl}
                          name={`${appt.patient?.firstName ?? ''} ${appt.patient?.lastName ?? ''}`}
                          size="sm"
                        />
                        <p className="font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {appt.patient?.firstName} {appt.patient?.lastName}
                        </p>
                      </div>
                    </td>
                    <td className="py-2 px-2 tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      <div>{fmtDateTime(appt.scheduledAt)}</div>
                      <div className="text-[11px] text-slate-400">{fmtEnum(appt.visitType)}</div>
                    </td>
                    <td className="py-2 px-2 max-w-[140px] truncate text-slate-600 dark:text-slate-300">
                      {appt.reason || 'Consultation'}
                    </td>
                    <td className="py-2 px-2 whitespace-nowrap">
                      <Badge tone={appointmentStatusTone(appt.status)}>{fmtEnum(appt.status)}</Badge>
                    </td>
                    <td className="py-2 pl-2 pr-1 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {appt.status === 'SCHEDULED' || appt.status === 'CONFIRMED' ? (
                          <Button
                            variant="secondary"
                            className="px-2 py-1 text-[11px] whitespace-nowrap"
                            onClick={() => statusMut.mutate({ id: appt.id, status: 'IN_PROGRESS' })}
                          >
                            Start
                          </Button>
                        ) : null}
                        {appt.status === 'CHECKED_IN' ? (
                          <Button
                            className="px-2 py-1 text-[11px] whitespace-nowrap"
                            onClick={() => statusMut.mutate({ id: appt.id, status: 'IN_PROGRESS' })}
                          >
                            Call In
                          </Button>
                        ) : null}
                        {appt.status === 'IN_PROGRESS' ? (
                          <Button
                            className="px-2 py-1 text-[11px] whitespace-nowrap"
                            onClick={() => statusMut.mutate({ id: appt.id, status: 'COMPLETED' })}
                          >
                            Complete
                          </Button>
                        ) : null}
                        <Button
                          variant="ghost"
                          className="px-1.5 py-1 text-[11px] whitespace-nowrap"
                          onClick={() => navigate(`/emr?patientId=${appt.patientId}`)}
                        >
                          EMR
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredQueue.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      No appointments scheduled.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {/* Inpatients & ICU Alerts + Lab/Radiology Results */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* Inpatients & ICU Alerts */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Assigned Inpatients & ICU Alerts</h2>
              <p className="text-xs text-slate-500">Live critical care acuity and ward census</p>
            </div>
            <Button variant="ghost" className="text-xs" onClick={() => navigate('/icu')}>
              Open ICU Board
            </Button>
          </div>

          {data.icuAlerts?.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">ICU Deterioration & Acuity Feed</p>
              <div className="space-y-2">
                {data.icuAlerts.slice(0, 4).map((alert: any) => (
                  <div
                    key={alert.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar src={alert.photoUrl} name={alert.patientName} size="sm" />
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {alert.patientName} · <span className="font-normal text-slate-500">{alert.bedLabel}</span>
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          NEWS2 {alert.news2Score} · SOFA {alert.sofaScore}
                          {alert.spo2 ? ` · SpO2 ${alert.spo2}%` : ''}
                          {alert.gcs ? ` · GCS ${alert.gcs}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge tone={alert.severity === 'CRITICAL' ? 'rose' : alert.severity === 'HIGH' ? 'amber' : 'blue'}>
                        {fmtEnum(alert.severity)}
                      </Badge>
                      <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => navigate(`/emr?patientId=${alert.patientId}`)}>
                        EMR
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">Active Ward Inpatients</p>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {(data.inpatients ?? []).slice(0, 5).map((adm: any) => (
                <div key={adm.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <Avatar
                      src={adm.patient?.photoUrl}
                      name={`${adm.patient?.firstName ?? ''} ${adm.patient?.lastName ?? ''}`}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        {adm.patient?.firstName} {adm.patient?.lastName}
                      </p>
                      <p className="text-[11px] text-slate-500 whitespace-normal break-words leading-snug mt-0.5">
                        {adm.bedLabel} · {adm.diagnosis || 'Under Inpatient Observation'}
                      </p>
                    </div>
                  </div>
                  <Button variant="secondary" className="px-2.5 py-1 text-xs shrink-0 whitespace-nowrap" onClick={() => openSoapFor(adm.patientId)}>
                    Round Note
                  </Button>
                </div>
              ))}
            </div>
          </div>
        </Card>

        {/* Pending Lab & Radiology Results */}
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Pending Lab & Radiology Results</h2>
              <p className="text-xs text-slate-500">Review results and acknowledge clinical reports</p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setDiagTab('LAB')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition whitespace-nowrap ${
                  diagTab === 'LAB'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {t(`Lab (${data.pendingLabs?.length ?? 0})`)}
              </button>
              <button
                type="button"
                onClick={() => setDiagTab('RADIOLOGY')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition whitespace-nowrap ${
                  diagTab === 'RADIOLOGY'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {t(`Radiology (${data.pendingRadiology?.length ?? 0})`)}
              </button>
            </div>
          </div>

          {diagTab === 'LAB' ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {(data.pendingLabs ?? []).slice(0, 8).map((lab: any) => (
                <div key={lab.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {lab.patient?.firstName} {lab.patient?.lastName}
                      </span>
                      <Badge tone={lab.priority === 'STAT' ? 'rose' : lab.priority === 'URGENT' ? 'amber' : 'neutral'}>
                        {fmtEnum(lab.priority)}
                      </Badge>
                      <Badge tone={lab.status === 'COMPLETED' || lab.status === 'VERIFIED' ? 'emerald' : 'blue'}>
                        {fmtEnum(lab.status)}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 truncate">{lab.testSummary}</p>
                  </div>
                  <div className="shrink-0">
                    {lab.reviewedAt ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600">
                        <ClipboardCheck className="h-3.5 w-3.5" /> Reviewed
                      </span>
                    ) : (
                      <Button
                        variant="secondary"
                        className="px-2.5 py-1 text-xs"
                        onClick={() => ackOrderMut.mutate(lab.id)}
                        disabled={ackOrderMut.isPending}
                      >
                        Mark Reviewed
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {(data.pendingRadiology ?? []).slice(0, 8).map((rad: any) => (
                <div key={rad.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Scan className="h-3.5 w-3.5 text-slate-400" />
                      <span className="font-semibold text-slate-900 dark:text-slate-100">{rad.modality}: {rad.studyName}</span>
                      <Badge tone={rad.status === 'REPORTED' ? 'emerald' : 'amber'}>{fmtEnum(rad.status)}</Badge>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                      {rad.patient?.firstName} {rad.patient?.lastName}
                    </p>
                    {rad.impression && <p className="text-[11px] text-slate-500 truncate">{rad.impression}</p>}
                  </div>
                  <div className="shrink-0">
                    {rad.reviewedAt ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600">
                        <ClipboardCheck className="h-3.5 w-3.5" /> Reviewed
                      </span>
                    ) : (
                      <Button
                        variant="secondary"
                        className="px-2.5 py-1 text-xs"
                        onClick={() => ackOrderMut.mutate(rad.id)}
                      >
                        Mark Reviewed
                      </Button>
                    )}
                  </div>
                </div>
              ))}
              {(data.pendingRadiology ?? []).length === 0 && (
                <p className="py-6 text-center text-xs text-slate-400">No pending radiology studies.</p>
              )}
            </div>
          )}
        </Card>
      </div>

      {/* Shifts & Leave Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Upcoming Shift Schedule</h2>
            <Button variant="ghost" className="text-xs" onClick={() => navigate('/shifts')}>Full Roster</Button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {(data.shifts ?? []).slice(0, 6).map((sh: any) => (
              <div key={sh.id} className="py-2 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2.5">
                  <Clock className="h-3.5 w-3.5 text-slate-400" />
                  <div>
                    <p className="font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                      {fmtDateOnly(sh.date)} · {sh.startTime}–{sh.endTime}
                    </p>
                    <p className="text-[11px] text-slate-500">{sh.wardName || profile.department}</p>
                  </div>
                </div>
                <Badge tone={sh.shiftType === 'ON_CALL' ? 'amber' : 'blue'}>{fmtEnum(sh.shiftType)}</Badge>
              </div>
            ))}
            {(data.shifts ?? []).length === 0 && (
              <p className="py-4 text-center text-xs text-slate-400">No upcoming shifts assigned.</p>
            )}
          </div>
        </Card>

        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Leave Balances & Requests</h2>
            <Button variant="secondary" className="text-xs px-2.5 py-1" onClick={() => setLeaveOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> Request Leave
            </Button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {(data.leaveBalances ?? []).map((lb: any) => (
              <div key={lb.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5">
                <p className="text-[11px] text-slate-500">{fmtEnum(lb.leaveType)}</p>
                <p className="text-base font-bold tabular-nums mt-0.5">
                  {tn(lb.remaining)} <span className="text-xs font-normal text-slate-400">/ {tn(lb.allocated)}{isBn ? 'দিন' : 'd'}</span>
                </p>
              </div>
            ))}
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {(data.leaveRequests ?? []).slice(0, 3).map((lr: any) => (
              <div key={lr.id} className="py-2 flex items-center justify-between text-xs">
                <div>
                  <p className="font-medium">{fmtEnum(lr.leaveType)} ({tn(lr.days)}{isBn ? 'দিন' : 'd'})</p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    {fmtDateOnly(lr.startDate)} – {fmtDateOnly(lr.endDate)}
                  </p>
                </div>
                <Badge tone={lr.status === 'APPROVED' ? 'emerald' : lr.status === 'REJECTED' ? 'rose' : 'amber'}>
                  {fmtEnum(lr.status)}
                </Badge>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Quick Prescription Modal */}
      {rxOpen && (
      <QuickModal onClose={() => setRxOpen(false)} title="Issue Electronic Prescription" size="lg">
        <div className="space-y-4">
          <div>
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Patient</label>
            <SearchableSelect
              className="mt-1"
              value={rxForm.patientId}
              onChange={(v) => setRxForm((f) => ({ ...f, patientId: v }))}
              options={(data.patients ?? []).map((p: any) => ({
                value: p.id,
                label: `${p.firstName} ${p.lastName}`,
                sublabel: [p.phone, p.bloodGroup].filter(Boolean).join(' · ') || undefined,
              }))}
              placeholder="Select patient..."
              searchPlaceholder="Search patient by name..."
            />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Medications</span>
              <Button
                type="button"
                variant="secondary"
                className="px-2.5 py-1 text-xs"
                onClick={() =>
                  setRxForm((f) => ({
                    ...f,
                    items: [
                      ...f.items,
                      { medicineId: '', medicineName: '', dosage: '500mg', frequency: '1-0-1', duration: '5 days', route: 'ORAL', quantity: 10 },
                    ],
                  }))
                }
              >
                <Plus className="h-3.5 w-3.5" /> Add Medication
              </Button>
            </div>
            {rxForm.items.map((item, idx) => (
              <div key={idx} className="grid grid-cols-1 sm:grid-cols-6 gap-2 rounded-lg border border-slate-200 dark:border-slate-800 p-2.5">
                <div className="sm:col-span-2">
                  <SearchableSelect
                    value={item.medicineId}
                    onChange={(val) => {
                      const med = (data.medicines ?? []).find((m: any) => m.id === val);
                      setRxForm((f) => ({
                        ...f,
                        items: f.items.map((it, i) =>
                          i === idx
                            ? {
                                ...it,
                                medicineId: val,
                                medicineName: med ? `${med.name} ${med.strength ?? ''}`.trim() : it.medicineName,
                                dosage: med?.strength || it.dosage,
                              }
                            : it,
                        ),
                      }));
                    }}
                    options={(data.medicines ?? []).map((m: any) => ({
                      value: m.id,
                      label: `${m.name} ${m.strength ?? ''}`.trim(),
                      sublabel: m.genericName ?? undefined,
                    }))}
                    placeholder="Select medication..."
                    searchPlaceholder="Search medicine..."
                  />
                  {!item.medicineId && (
                    <Input
                      className="mt-1"
                      placeholder="Medication name"
                      value={item.medicineName}
                      onChange={(e) =>
                        setRxForm((f) => ({
                          ...f,
                          items: f.items.map((it, i) => (i === idx ? { ...it, medicineName: e.target.value } : it)),
                        }))
                      }
                    />
                  )}
                </div>
                <Input
                  placeholder="Dosage"
                  value={item.dosage}
                  onChange={(e) =>
                    setRxForm((f) => ({
                      ...f,
                      items: f.items.map((it, i) => (i === idx ? { ...it, dosage: e.target.value } : it)),
                    }))
                  }
                />
                <Input
                  placeholder="Freq (1-0-1)"
                  value={item.frequency}
                  onChange={(e) =>
                    setRxForm((f) => ({
                      ...f,
                      items: f.items.map((it, i) => (i === idx ? { ...it, frequency: e.target.value } : it)),
                    }))
                  }
                />
                <Input
                  placeholder="Duration"
                  value={item.duration}
                  onChange={(e) =>
                    setRxForm((f) => ({
                      ...f,
                      items: f.items.map((it, i) => (i === idx ? { ...it, duration: e.target.value } : it)),
                    }))
                  }
                />
                <div className="flex items-center gap-1">
                  <Input
                    type="number"
                    min={1}
                    value={item.quantity}
                    onChange={(e) =>
                      setRxForm((f) => ({
                        ...f,
                        items: f.items.map((it, i) => (i === idx ? { ...it, quantity: Number(e.target.value) } : it)),
                      }))
                    }
                  />
                  {rxForm.items.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      className="px-2"
                      onClick={() => setRxForm((f) => ({ ...f, items: f.items.filter((_, i) => i !== idx) }))}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div>
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Clinical Instructions</label>
            <Input
              className="mt-1"
              placeholder="Take after meals, monitor BP..."
              value={rxForm.notes}
              onChange={(e) => setRxForm((f) => ({ ...f, notes: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRxOpen(false)}>Cancel</Button>
            <Button
              onClick={() => createRxMut.mutate()}
              disabled={createRxMut.isPending || !rxForm.patientId || rxForm.items.some((i) => !i.medicineName.trim())}
            >
              {createRxMut.isPending ? 'Issuing...' : 'Sign & Issue Prescription'}
            </Button>
          </div>
        </div>
      </QuickModal>
      )}

      {/* Quick SOAP Note Modal */}
      {soapOpen && (
      <QuickModal onClose={() => setSoapOpen(false)} title="Write Clinical SOAP Note" size="lg">
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Patient</label>
              <SearchableSelect
                className="mt-1"
                value={soapForm.patientId}
                onChange={(v) => setSoapForm((f) => ({ ...f, patientId: v }))}
                options={(data.patients ?? []).map((p: any) => ({
                  value: p.id,
                  label: `${p.firstName} ${p.lastName}`,
                  sublabel: [p.phone, p.bloodGroup].filter(Boolean).join(' · ') || undefined,
                }))}
                placeholder="Select patient..."
                searchPlaceholder="Search patient..."
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Primary ICD-10 Diagnosis</label>
              <Select
                className="mt-1"
                value={soapForm.icd10Code}
                onChange={(e) => {
                  const found = ICD10_QUICK.find((c) => c.code === e.target.value);
                  setSoapForm((f) => ({ ...f, icd10Code: e.target.value, icd10Label: found?.label ?? '' }));
                }}
              >
                {sortByNameAsc([...ICD10_QUICK], (c) => c.label).map((c) => (
                  <option key={c.code} value={c.code}>{c.label} ({c.code})</option>
                ))}
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Subjective</label>
              <textarea
                rows={3}
                className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                placeholder="Patient history & symptoms..."
                value={soapForm.subjective}
                onChange={(e) => setSoapForm((f) => ({ ...f, subjective: e.target.value }))}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Objective</label>
              <textarea
                rows={3}
                className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                placeholder="Physical exam findings & vitals..."
                value={soapForm.objective}
                onChange={(e) => setSoapForm((f) => ({ ...f, objective: e.target.value }))}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Assessment</label>
              <textarea
                rows={2}
                className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                placeholder="Clinical impression..."
                value={soapForm.assessment}
                onChange={(e) => setSoapForm((f) => ({ ...f, assessment: e.target.value }))}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Plan</label>
              <textarea
                rows={2}
                className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                placeholder="Treatment & follow-up plan..."
                value={soapForm.plan}
                onChange={(e) => setSoapForm((f) => ({ ...f, plan: e.target.value }))}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setSoapOpen(false)}>Cancel</Button>
            <Button
              onClick={() => createSoapMut.mutate()}
              disabled={createSoapMut.isPending || !soapForm.subjective || !soapForm.objective || !soapForm.assessment || !soapForm.plan}
            >
              {createSoapMut.isPending ? 'Saving...' : 'Save SOAP Note'}
            </Button>
          </div>
        </div>
      </QuickModal>
      )}

      {/* Quick Leave Request Modal */}
      {leaveOpen && (
      <QuickModal onClose={() => setLeaveOpen(false)} title="Submit Leave Request">
        <div className="space-y-3">
          <div>
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Leave Type</label>
            <Select
              className="mt-1"
              value={leaveForm.leaveType}
              onChange={(e) => setLeaveForm((f) => ({ ...f, leaveType: e.target.value }))}
            >
              {sortByNameAsc(
                [
                  { value: 'ANNUAL', label: t('Annual Leave') },
                  { value: 'EMERGENCY', label: t('Emergency Leave') },
                  { value: 'SICK', label: t('Sick Leave') },
                  { value: 'UNPAID', label: t('Unpaid Leave') },
                ],
                (l) => l.label,
              ).map((l) => (
                <option key={l.value} value={l.value}>{l.label}</option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Start Date</label>
              <Input
                type="date"
                className="mt-1"
                value={leaveForm.startDate}
                onChange={(e) => setLeaveForm((f) => ({ ...f, startDate: e.target.value }))}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">End Date</label>
              <Input
                type="date"
                className="mt-1"
                value={leaveForm.endDate}
                onChange={(e) => setLeaveForm((f) => ({ ...f, endDate: e.target.value }))}
              />
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Reason</label>
            <Input
              className="mt-1"
              placeholder="Brief reason or coverage arrangement..."
              value={leaveForm.reason}
              onChange={(e) => setLeaveForm((f) => ({ ...f, reason: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setLeaveOpen(false)}>Cancel</Button>
            <Button
              onClick={() => createLeaveMut.mutate()}
              disabled={createLeaveMut.isPending || leaveForm.reason.trim().length < 3}
            >
              {createLeaveMut.isPending ? 'Submitting...' : 'Submit Request'}
            </Button>
          </div>
        </div>
      </QuickModal>
      )}
    </div>
  );
}
