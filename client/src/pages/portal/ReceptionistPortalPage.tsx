import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  AlertTriangle,
  BadgeCheck,
  CalendarPlus,
  CreditCard,
  FileDown,
  IdCard,
  Receipt,
  Search,
  UserPlus,
  Users,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import {
  appointmentStatusTone,
  fmtCurrency,
  fmtDateOnly,
  fmtDateTime,
  fmtDoctorName,
  fmtEnum,
  fmtQueueToken,
  getDoctorVisitFee,
  sortByNameAsc,
} from '../../lib/utils';
import { BLOOD_GROUPS, GUARDIAN_RELATIONS } from '../../lib/options';
import { Badge, Button, Card, Input, Select, Skeleton } from '../../components/ui/Primitives';
import { QuickModal, downloadAuthFile } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { Avatar } from '../../components/ui/Avatar';
import { PhotoUploader } from '../../components/ui/PhotoUploader';
import { useLanguage } from '../../i18n/LanguageContext';

function toLocalDateTimeInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function ReceptionistPortalPage() {
  const qc = useQueryClient();
  const { t, tn, isBn } = useLanguage();
  const [queueSearch, setQueueSearch] = useState('');
  const [queueStatus, setQueueStatus] = useState('');
  const [deskTab, setDeskTab] = useState<'QUEUE' | 'VISITORS' | 'BILLING'>('QUEUE');
  const [invSearch, setInvSearch] = useState('');

  // Modals
  const [regOpen, setRegOpen] = useState(false);
  const [bookOpen, setBookOpen] = useState(false);
  const [visitorOpen, setVisitorOpen] = useState(false);
  const [receiptInv, setReceiptInv] = useState<any | null>(null);
  const [payInv, setPayInv] = useState<any | null>(null);
  const [payForm, setPayForm] = useState({ amount: '', method: 'CASH', reference: '' });

  // Fast Patient Registration state + duplicate check
  const [regErr, setRegErr] = useState('');
  const [dupMatches, setDupMatches] = useState<any[]>([]);
  const [regForm, setRegForm] = useState({
    firstName: '',
    lastName: '',
    phone: '',
    email: '',
    nationalId: '',
    gender: 'MALE',
    bloodGroup: 'O+',
    dateOfBirth: '1992-01-01',
    city: 'Dhaka',
    address: '',
    photoUrl: '',
    guardianName: '',
    guardianRelation: 'Father',
    guardianPhone: '',
    guardianNid: '',
    guardianPhotoUrl: '',
  });

  // Quick Appointment state + double-booking check
  const [bookErr, setBookErr] = useState('');
  const [bookConflict, setBookConflict] = useState<{ doctorOverlap: any | null; samePatientSameDay: any | null }>({
    doctorOverlap: null,
    samePatientSameDay: null,
  });
  const [bookForm, setBookForm] = useState({
    patientId: '',
    doctorId: '',
    scheduledAt: toLocalDateTimeInput(new Date(Date.now() + 3600 * 1000)),
    durationMin: '30',
    visitType: 'OPD',
    reason: '',
  });

  // Visitor Pass state
  const [visErr, setVisErr] = useState('');
  const [visForm, setVisForm] = useState({
    visitorName: '',
    visiting: '',
    badgeNumber: '',
    photoUrl: '',
  });

  const { data, isLoading, error } = useQuery<any>({
    queryKey: ['portal-receptionist'],
    queryFn: () => apiFetch('/portals/receptionist'),
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ['portal-receptionist'] });

  // Debounced Patient Duplicate Check
  useEffect(() => {
    if (!regOpen) {
      setDupMatches([]);
      return;
    }
    const hasKey =
      regForm.phone.trim().length >= 6 ||
      regForm.email.trim().includes('@') ||
      regForm.nationalId.trim().length >= 5 ||
      (regForm.firstName.trim().length >= 2 && regForm.lastName.trim().length >= 2 && Boolean(regForm.dateOfBirth));
    if (!hasKey) {
      setDupMatches([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const qs = new URLSearchParams();
        if (regForm.firstName.trim()) qs.set('firstName', regForm.firstName.trim());
        if (regForm.lastName.trim()) qs.set('lastName', regForm.lastName.trim());
        if (regForm.phone.trim()) qs.set('phone', regForm.phone.trim());
        if (regForm.email.trim()) qs.set('email', regForm.email.trim());
        if (regForm.nationalId.trim()) qs.set('nationalId', regForm.nationalId.trim());
        if (regForm.dateOfBirth) qs.set('dateOfBirth', regForm.dateOfBirth);
        const r = await apiFetch<{ matches: any[] }>(`/patients/check-duplicate?${qs.toString()}`);
        setDupMatches(r?.matches ?? []);
      } catch {
        setDupMatches([]);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [regOpen, regForm.firstName, regForm.lastName, regForm.phone, regForm.email, regForm.nationalId, regForm.dateOfBirth]);

  // Debounced Doctor Double-Booking Check
  useEffect(() => {
    if (!bookOpen || !bookForm.doctorId || !bookForm.scheduledAt) {
      setBookConflict({ doctorOverlap: null, samePatientSameDay: null });
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({
          doctorId: bookForm.doctorId,
          scheduledAt: bookForm.scheduledAt,
          durationMin: bookForm.durationMin || '30',
        });
        if (bookForm.patientId) qs.set('patientId', bookForm.patientId);
        const r = await apiFetch<any>(`/appointments/check-conflict?${qs.toString()}`);
        setBookConflict({
          doctorOverlap: r?.doctorOverlap ?? null,
          samePatientSameDay: r?.samePatientSameDay ?? null,
        });
      } catch {
        setBookConflict({ doctorOverlap: null, samePatientSameDay: null });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [bookOpen, bookForm.doctorId, bookForm.patientId, bookForm.scheduledAt, bookForm.durationMin]);

  const queueMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/portals/receptionist/appointments/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: (_res, vars) => {
      toast.success(
        vars.status === 'CHECKED_IN'
          ? (isBn ? 'রোগী চেক-ইন সম্পন্ন ও টোকেন প্রদান করা হয়েছে' : 'Patient checked in & token assigned')
          : (isBn ? 'সারি হালনাগাদ হয়েছে' : 'Queue updated'),
      );
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const registerPatientMut = useMutation({
    mutationFn: () => apiFetch<any>('/patients', { method: 'POST', body: JSON.stringify(regForm) }),
    onSuccess: (created) => {
      toast.success(
        isBn
          ? `নিবন্ধিত: ${created.firstName} ${created.lastName} (${created.patientCode})`
          : `Registered ${created.firstName} ${created.lastName} (${created.patientCode})`,
      );
      setRegOpen(false);
      setRegErr('');
      refresh();
      // Pre-fill quick booking for newly registered patient
      setBookForm((f) => ({
        ...f,
        patientId: created.id,
        doctorId: f.doctorId || data?.doctors?.[0]?.id || '',
      }));
    },
    onError: (e: Error) => setRegErr(e.message),
  });

  const bookApptMut = useMutation({
    mutationFn: () =>
      apiFetch<any>('/appointments', {
        method: 'POST',
        body: JSON.stringify({
          patientId: bookForm.patientId,
          doctorId: bookForm.doctorId,
          scheduledAt: bookForm.scheduledAt,
          durationMin: Number(bookForm.durationMin) || 30,
          visitType: bookForm.visitType,
          reason: bookForm.reason,
        }),
      }),
    onSuccess: (created) => {
      toast.success(
        isBn
          ? `বুকিং সম্পন্ন — টোকেন #${tn(created.queueNumber ?? '—')}`
          : `Booked Token #${created.queueNumber ?? '—'}`,
      );
      if (created?.warning) toast.warning(created.warning);
      setBookOpen(false);
      setBookErr('');
      refresh();
    },
    onError: (e: Error) => setBookErr(e.message),
  });

  const issueVisitorMut = useMutation({
    mutationFn: () => apiFetch('/portals/receptionist/visitors', { method: 'POST', body: JSON.stringify(visForm) }),
    onSuccess: () => {
      toast.success(isBn ? 'দর্শনার্থী পাস ইস্যু করা হয়েছে' : 'Visitor pass issued');
      setVisitorOpen(false);
      setVisErr('');
      setVisForm({ visitorName: '', visiting: '', badgeNumber: '', photoUrl: '' });
      refresh();
    },
    onError: (e: Error) => setVisErr(e.message),
  });

  const checkoutVisitorMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/portals/receptionist/visitors/${id}/checkout`, { method: 'PATCH' }),
    onSuccess: () => {
      toast.success(isBn ? 'দর্শনার্থী প্রস্থান সম্পন্ন হয়েছে' : 'Visitor checked out');
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const recordPayMut = useMutation({
    mutationFn: () =>
      apiFetch('/payments', {
        method: 'POST',
        body: JSON.stringify({
          invoiceId: payInv.id,
          amount: Number(payForm.amount),
          method: payForm.method,
          reference: payForm.reference || undefined,
        }),
      }),
    onSuccess: () => {
      toast.success(isBn ? 'পেমেন্ট গৃহীত এবং রসিদ হালনাগাদ হয়েছে' : 'Payment collected and receipt updated');
      setPayInv(null);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const filteredQueue = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    return (data?.queue ?? []).filter((a: any) => {
      if (queueStatus && a.status !== queueStatus) return false;
      if (!q) return true;
      const pName = `${a.patient?.firstName ?? ''} ${a.patient?.lastName ?? ''} ${a.patient?.patientCode ?? ''}`.toLowerCase();
      const dName = `${a.doctor?.firstName ?? ''} ${a.doctor?.lastName ?? ''}`.toLowerCase();
      const token = fmtQueueToken(a.queueNumber, a.doctor).toLowerCase();
      return pName.includes(q) || dName.includes(q) || String(a.queueNumber ?? '').includes(q) || token.includes(q);
    });
  }, [data?.queue, queueSearch, queueStatus]);

  const filteredInvoices = useMemo(() => {
    const q = invSearch.trim().toLowerCase();
    return (data?.invoices ?? []).filter((inv: any) => {
      if (!q) return true;
      const pName = `${inv.patient?.firstName ?? ''} ${inv.patient?.lastName ?? ''} ${inv.patient?.patientCode ?? ''}`.toLowerCase();
      return inv.invoiceCode.toLowerCase().includes(q) || pName.includes(q);
    });
  }, [data?.invoices, invSearch]);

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
      <Card className="p-6 text-center space-y-2">
        <p className="text-sm font-medium text-rose-600">Unable to load Receptionist Portal.</p>
        <p className="text-xs text-slate-500">{error instanceof Error ? error.message : 'Check role permissions.'}</p>
      </Card>
    );
  }

  const profile = data.profile;

  return (
    <div className="space-y-5">
      {/* Front-Desk Header */}
      <Card className="p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <Avatar
              src={profile.avatarUrl}
              name={`${profile.firstName} ${profile.lastName}`}
              size="xl"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 truncate">
                  {profile.firstName} {profile.lastName}
                </h1>
                <Badge tone="blue">Front Desk Portal</Badge>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">
                {profile.designation} · {profile.department}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">{profile.email}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              onClick={() => {
                setRegErr('');
                setRegOpen(true);
              }}
            >
              <UserPlus className="h-4 w-4" /> Register Patient
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setBookErr('');
                setBookForm((f) => ({
                  ...f,
                  patientId: f.patientId || data.patients?.[0]?.id || '',
                  doctorId: f.doctorId || data.doctors?.[0]?.id || '',
                }));
                setBookOpen(true);
              }}
            >
              <CalendarPlus className="h-4 w-4" /> Book Appointment
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setVisErr('');
                setVisitorOpen(true);
              }}
            >
              <IdCard className="h-4 w-4" /> Issue Visitor Pass
            </Button>
          </div>
        </div>
      </Card>

      {/* 4 KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">{t('Checked-In Tokens')}</p>
            <p className="text-2xl font-bold tabular-nums mt-1 text-emerald-600">{tn(data.kpis.checkedInCount)}</p>
            <p className="text-xs text-slate-500 mt-0.5">{t('Active waiting / in consult')}</p>
          </div>
          <div className="h-10 w-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center text-emerald-600">
            <BadgeCheck className="h-5 w-5" />
          </div>
        </Card>
        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">{t('Awaiting Check-In')}</p>
            <p className="text-2xl font-bold tabular-nums mt-1">{tn(data.kpis.upcomingQueueCount)}</p>
            <p className="text-xs text-slate-500 mt-0.5">{t('Scheduled & confirmed')}</p>
          </div>
          <div className="h-10 w-10 rounded-lg bg-blue-50 dark:bg-blue-950/60 flex items-center justify-center text-blue-600">
            <Users className="h-5 w-5" />
          </div>
        </Card>
        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">{t('Active Visitor Passes')}</p>
            <p className="text-2xl font-bold tabular-nums mt-1">{tn(data.kpis.activeVisitorsCount)}</p>
            <p className="text-xs text-slate-500 mt-0.5">{t('Currently inside facility')}</p>
          </div>
          <div className="h-10 w-10 rounded-lg bg-amber-50 dark:bg-amber-950/60 flex items-center justify-center text-amber-600">
            <IdCard className="h-5 w-5" />
          </div>
        </Card>
        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">{t('Pending Invoices')}</p>
            <p className="text-2xl font-bold tabular-nums mt-1 text-rose-600">{tn(data.kpis.pendingInvoicesCount)}</p>
            <p className="text-xs text-slate-500 mt-0.5">{t('Balance due at desk')}</p>
          </div>
          <div className="h-10 w-10 rounded-lg bg-rose-50 dark:bg-rose-950/60 flex items-center justify-center text-rose-600">
            <Receipt className="h-5 w-5" />
          </div>
        </Card>
      </div>

      {/* Live Token Display Strip */}
      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t('Live Token Display Board')}</h2>
          <span className="text-xs text-slate-500 tabular-nums">{t(`${data.callingTokens?.length ?? 0} active tokens`)}</span>
        </div>
        {(data.callingTokens ?? []).length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {data.callingTokens.slice(0, 8).map((tok: any) => (
              <div
                key={tok.id}
                className="flex items-center justify-between gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="min-w-[3rem] h-9 px-2 rounded-lg bg-emerald-600 text-white font-mono text-xs font-bold flex items-center justify-center shrink-0 tabular-nums whitespace-nowrap">
                    {fmtQueueToken(tok.queueNumber, tok.doctor)}
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {tok.patient?.firstName} {tok.patient?.lastName}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">{fmtDoctorName(tok.doctor)}</p>
                  </div>
                </div>
                <Badge tone={appointmentStatusTone(tok.status)}>{fmtEnum(tok.status)}</Badge>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-400 py-2">{t('No patients checked in yet. Check in a scheduled patient below to issue a queue token.')}</p>
        )}
      </Card>

      {/* Main Front-Desk Workspace Tabs */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            {[
              { key: 'QUEUE' as const, label: t('Check-In Queue') },
              { key: 'VISITORS' as const, label: isBn ? `দর্শনার্থী পাস (${tn(data.visitors?.length ?? 0)})` : `Visitor Passes (${data.visitors?.length ?? 0})` },
              { key: 'BILLING' as const, label: t('Invoice & Receipt Lookup') },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setDeskTab(item.key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap ${
                  deskTab === item.key
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {deskTab === 'QUEUE' && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-56">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <Input
                  value={queueSearch}
                  onChange={(e) => setQueueSearch(e.target.value)}
                  placeholder="Search patient, doctor, #..."
                  className="pl-8 text-xs"
                />
              </div>
              <Select className="w-40 text-xs" value={queueStatus} onChange={(e) => setQueueStatus(e.target.value)}>
                <option value="">All Statuses</option>
                <option value="SCHEDULED">Scheduled</option>
                <option value="CONFIRMED">Confirmed</option>
                <option value="CHECKED_IN">Checked In</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="COMPLETED">Completed</option>
              </Select>
            </div>
          )}

          {deskTab === 'VISITORS' && (
            <Button variant="secondary" className="text-xs" onClick={() => setVisitorOpen(true)}>
              <IdCard className="h-3.5 w-3.5" /> New Visitor Pass
            </Button>
          )}

          {deskTab === 'BILLING' && (
            <div className="relative w-64">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <Input
                value={invSearch}
                onChange={(e) => setInvSearch(e.target.value)}
                placeholder="Search invoice code or patient..."
                className="pl-8 text-xs"
              />
            </div>
          )}
        </div>

        {/* Tab 1: Check-In Queue */}
        {deskTab === 'QUEUE' && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3 font-medium">Token</th>
                  <th className="py-2.5 pr-3 font-medium">Patient</th>
                  <th className="py-2.5 pr-3 font-medium">Doctor</th>
                  <th className="py-2.5 pr-3 font-medium">Scheduled</th>
                  <th className="py-2.5 pr-3 font-medium">Status</th>
                  <th className="py-2.5 text-right font-medium">Desk Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredQueue.slice(0, 15).map((a: any) => (
                  <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 pr-3 font-mono font-semibold tabular-nums whitespace-nowrap">
                      {fmtQueueToken(a.queueNumber, a.doctor)}
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar src={a.patient?.photoUrl} name={`${a.patient?.firstName ?? ''} ${a.patient?.lastName ?? ''}`} size="sm" />
                        <div>
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {a.patient?.firstName} {a.patient?.lastName}
                          </p>
                          <p className="text-[11px] text-slate-500 tabular-nums">{a.patient?.phone || '—'}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2">
                        <Avatar src={a.doctor?.avatarUrl} name={`${a.doctor?.firstName ?? ''} ${a.doctor?.lastName ?? ''}`} size="sm" />
                        <div>
                          <p className="font-medium">{fmtDoctorName(a.doctor)}</p>
                          <p className="text-[11px] text-slate-500">
                            {a.doctor?.specialization || a.doctor?.designation}
                            {getDoctorVisitFee(a.doctor, a.visitType) > 0 && (
                              <> · <span className="font-semibold text-emerald-700 dark:text-emerald-400">{fmtCurrency(getDoctorVisitFee(a.doctor, a.visitType), 0)}</span></>
                            )}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums text-slate-600 dark:text-slate-300">
                      <div>{fmtDateTime(a.scheduledAt)}</div>
                      <div className="text-[11px] text-slate-400">{fmtEnum(a.visitType)}</div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <Badge tone={appointmentStatusTone(a.status)}>{fmtEnum(a.status)}</Badge>
                    </td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {a.status === 'SCHEDULED' && (
                          <Button variant="secondary" className="px-2 py-1 text-xs" onClick={() => queueMut.mutate({ id: a.id, status: 'CONFIRMED' })}>
                            Confirm
                          </Button>
                        )}
                        {(a.status === 'SCHEDULED' || a.status === 'CONFIRMED') && (
                          <Button className="px-2.5 py-1 text-xs" onClick={() => queueMut.mutate({ id: a.id, status: 'CHECKED_IN' })}>
                            Check In
                          </Button>
                        )}
                        {a.status === 'CHECKED_IN' && (
                          <Button variant="secondary" className="px-2.5 py-1 text-xs" onClick={() => queueMut.mutate({ id: a.id, status: 'IN_PROGRESS' })}>
                            Send In
                          </Button>
                        )}
                        {['SCHEDULED', 'CONFIRMED', 'CHECKED_IN'].includes(a.status) && (
                          <Button variant="ghost" className="px-2 py-1 text-xs text-rose-600" onClick={() => queueMut.mutate({ id: a.id, status: 'NO_SHOW' })}>
                            No Show
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 2: Visitor Passes */}
        {deskTab === 'VISITORS' && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3 font-medium">Badge</th>
                  <th className="py-2.5 pr-3 font-medium">Visitor</th>
                  <th className="py-2.5 pr-3 font-medium">Purpose / Visiting</th>
                  <th className="py-2.5 pr-3 font-medium">Check-In</th>
                  <th className="py-2.5 pr-3 font-medium">Status</th>
                  <th className="py-2.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(data.visitors ?? []).map((v: any) => (
                  <tr key={v.id}>
                    <td className="py-2.5 pr-3 font-mono font-semibold">{v.badgeNumber || 'PASS'}</td>
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar src={v.photoUrl} name={v.visitorName} size="sm" />
                        <span className="font-medium text-slate-900 dark:text-slate-100">{v.visitorName}</span>
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">
                      {v.visiting}
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums text-slate-500">{fmtDateTime(v.checkIn)}</td>
                    <td className="py-2.5 pr-3">
                      <Badge tone={v.checkOut ? 'neutral' : 'emerald'}>{v.checkOut ? 'Checked Out' : 'Active Pass'}</Badge>
                    </td>
                    <td className="py-2.5 text-right">
                      {!v.checkOut ? (
                        <Button variant="secondary" className="px-2.5 py-1 text-xs" onClick={() => checkoutVisitorMut.mutate(v.id)}>
                          Check Out
                        </Button>
                      ) : (
                        <span className="text-[11px] text-slate-400 tabular-nums">{fmtDateTime(v.checkOut)}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 3: Billing & Invoice Receipt Lookup */}
        {deskTab === 'BILLING' && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3 font-medium">Patient</th>
                  <th className="py-2.5 pr-3 font-medium">Issued</th>
                  <th className="py-2.5 pr-3 font-medium text-right">Total</th>
                  <th className="py-2.5 pr-3 font-medium text-right">Paid</th>
                  <th className="py-2.5 pr-3 font-medium text-right">Balance</th>
                  <th className="py-2.5 pr-3 font-medium">Status</th>
                  <th className="py-2.5 text-right font-medium">Receipt & Pay</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredInvoices.slice(0, 15).map((inv: any) => (
                  <tr key={inv.id}>
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {inv.patient?.firstName} {inv.patient?.lastName}
                      </div>
                      <div className="text-[11px] text-slate-500">{inv.patient?.phone || 'Walk-in'}</div>
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums text-slate-500">{fmtDateOnly(inv.createdAt)}</td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{fmtCurrency(inv.totalAmount)}</td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-emerald-600">{fmtCurrency(inv.paidAmount)}</td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums font-semibold">{fmtCurrency(inv.balanceDue)}</td>
                    <td className="py-2.5 pr-3">
                      <Badge tone={inv.status === 'PAID' ? 'emerald' : inv.status === 'VOID' ? 'neutral' : 'amber'}>
                        {fmtEnum(inv.status)}
                      </Badge>
                    </td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button variant="secondary" className="px-2 py-1 text-xs" onClick={() => setReceiptInv(inv)}>
                          Receipt
                        </Button>
                        <Button
                          variant="ghost"
                          className="px-2 py-1 text-xs"
                          onClick={() => downloadAuthFile(`/billing/invoices/${inv.id}/pdf`, `${inv.invoiceCode}.pdf`)}
                          title="Download Invoice PDF"
                        >
                          <FileDown className="h-3.5 w-3.5" />
                        </Button>
                        {inv.balanceDue > 0 && inv.status !== 'VOID' && (
                          <Button
                            className="px-2.5 py-1 text-xs"
                            onClick={() => {
                              setPayInv(inv);
                              setPayForm({ amount: String(inv.balanceDue), method: 'CASH', reference: '' });
                            }}
                          >
                            <CreditCard className="h-3.5 w-3.5" /> Collect
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Fast Front-Desk Patient Registration Modal */}
      {regOpen && (
      <QuickModal onClose={() => setRegOpen(false)} title="Fast Front-Desk Patient Registration" size="lg">
        <div className="space-y-4">
          {dupMatches.length > 0 && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/50 dark:border-amber-800 p-3 text-xs text-amber-800 dark:text-amber-200 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Possible duplicate patient detected
              </div>
              {dupMatches.map((m) => (
                <div key={m.id}>
                  {m.name} ({m.patientCode}) · {m.phone} · Matched: {(m.matchReasons ?? []).join(', ')}
                </div>
              ))}
            </div>
          )}
          {regErr && (
            <div className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/50 p-2.5 text-xs text-rose-700 dark:text-rose-200">
              {regErr}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <PhotoUploader
              category="patients"
              label="Patient Photo"
              value={regForm.photoUrl}
              onChange={(url) => setRegForm((f) => ({ ...f, photoUrl: url ?? '' }))}
            />
            <PhotoUploader
              category="guardians"
              label="Guardian Photo (Optional)"
              value={regForm.guardianPhotoUrl}
              onChange={(url) => setRegForm((f) => ({ ...f, guardianPhotoUrl: url ?? '' }))}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">First Name *</label>
              <Input className="mt-1" value={regForm.firstName} onChange={(e) => setRegForm((f) => ({ ...f, firstName: e.target.value }))} />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Last Name *</label>
              <Input className="mt-1" value={regForm.lastName} onChange={(e) => setRegForm((f) => ({ ...f, lastName: e.target.value }))} />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Phone *</label>
              <Input className="mt-1" placeholder="+88017..." value={regForm.phone} onChange={(e) => setRegForm((f) => ({ ...f, phone: e.target.value }))} />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Gender</label>
              <Select className="mt-1" value={regForm.gender} onChange={(e) => setRegForm((f) => ({ ...f, gender: e.target.value }))}>
                <option value="FEMALE">Female</option>
                <option value="MALE">Male</option>
                <option value="OTHER">Other</option>
              </Select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Blood Group</label>
              <Select className="mt-1" value={regForm.bloodGroup} onChange={(e) => setRegForm((f) => ({ ...f, bloodGroup: e.target.value }))}>
                {BLOOD_GROUPS.map((bg) => <option key={bg} value={bg}>{bg}</option>)}
              </Select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Date of Birth</label>
              <Input type="date" className="mt-1" value={regForm.dateOfBirth} onChange={(e) => setRegForm((f) => ({ ...f, dateOfBirth: e.target.value }))} />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">National ID / NID</label>
              <Input className="mt-1" value={regForm.nationalId} onChange={(e) => setRegForm((f) => ({ ...f, nationalId: e.target.value }))} />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Guardian / Attendant Details</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input placeholder="Guardian full name" value={regForm.guardianName} onChange={(e) => setRegForm((f) => ({ ...f, guardianName: e.target.value }))} />
              <Select value={regForm.guardianRelation} onChange={(e) => setRegForm((f) => ({ ...f, guardianRelation: e.target.value }))}>
                {sortByNameAsc([...GUARDIAN_RELATIONS], (rel) => t(rel)).map((rel) => (
                  <option key={rel} value={rel}>{t(rel)}</option>
                ))}
              </Select>
              <Input placeholder="Guardian phone" value={regForm.guardianPhone} onChange={(e) => setRegForm((f) => ({ ...f, guardianPhone: e.target.value }))} />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRegOpen(false)}>Cancel</Button>
            <Button
              onClick={() => registerPatientMut.mutate()}
              disabled={registerPatientMut.isPending || !regForm.firstName.trim() || !regForm.lastName.trim() || regForm.phone.trim().length < 5}
            >
              {registerPatientMut.isPending ? 'Registering...' : 'Complete Registration'}
            </Button>
          </div>
        </div>
      </QuickModal>
      )}

      {/* Quick Appointment Booking Modal */}
      {bookOpen && (
      <QuickModal onClose={() => setBookOpen(false)} title="Quick Appointment Booking">
        <div className="space-y-3">
          {bookConflict.doctorOverlap && (
            <div className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/50 p-2.5 text-xs text-rose-700 dark:text-rose-200">
              {isBn
                ? `ডাবল-বুকিং সংঘর্ষ: ${bookConflict.doctorOverlap.doctorName}-এর ইতিমধ্যে এই সময়ে ${bookConflict.doctorOverlap.patientName}-এর সাথে অ্যাপয়েন্টমেন্ট রয়েছে।`
                : `Double-booking conflict: ${bookConflict.doctorOverlap.doctorName} already has ${bookConflict.doctorOverlap.patientName} at this time.`}
            </div>
          )}
          {!bookConflict.doctorOverlap && bookConflict.samePatientSameDay && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/50 p-2.5 text-xs text-amber-800 dark:text-amber-200">
              {isBn
                ? `বিজ্ঞপ্তি: ${bookConflict.samePatientSameDay.patientName}-এর ইতিমধ্যে এই দিনে ${bookConflict.samePatientSameDay.doctorName}-এর সাথে অ্যাপয়েন্টমেন্ট রয়েছে।`
                : `Note: ${bookConflict.samePatientSameDay.patientName} already has an appointment with ${bookConflict.samePatientSameDay.doctorName} on this day.`}
            </div>
          )}
          {bookErr && (
            <div className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/50 p-2.5 text-xs text-rose-700 dark:text-rose-200">
              {bookErr}
            </div>
          )}
          <div>
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Patient *</label>
            <div className="mt-1">
              <SearchableSelect
                required
                value={bookForm.patientId}
                onChange={(val) => setBookForm((f) => ({ ...f, patientId: val }))}
                placeholder="Select patient..."
                searchPlaceholder="Search patient by name or phone..."
                options={sortByNameAsc(data.patients ?? [], (p: any) => `${p.firstName ?? ''} ${p.lastName ?? ''}`).map((p: any) => ({
                  value: p.id,
                  label: `${p.firstName} ${p.lastName}`,
                  sublabel: p.phone || undefined,
                }))}
              />
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Doctor *</label>
            <div className="mt-1">
              <SearchableSelect
                required
                value={bookForm.doctorId}
                onChange={(val) => setBookForm((f) => ({ ...f, doctorId: val }))}
                placeholder="Select doctor..."
                searchPlaceholder="Search doctor or specialty..."
                options={sortByNameAsc(data.doctors ?? [], (d: any) => fmtDoctorName(d)).map((d: any) => ({
                  value: d.id,
                  label: fmtDoctorName(d),
                  sublabel: `${d.specialization || d.designation}${Number(d.consultationFee ?? 0) > 0 ? ` · ${fmtCurrency(getDoctorVisitFee(d, bookForm.visitType), 0)}` : ''}`,
                }))}
              />
            </div>
          </div>
          {(() => {
            const doc = (data.doctors ?? []).find((d: any) => d.id === bookForm.doctorId);
            if (!doc) return null;
            const fee = getDoctorVisitFee(doc, bookForm.visitType);
            return (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-2 text-xs">
                <span>
                  {t('Visit Fee')} ({fmtEnum(bookForm.visitType)}):{' '}
                  <strong className="text-emerald-700 dark:text-emerald-400 tabular-nums">{fmtCurrency(fee, 0)}</strong>
                </span>
                {Number(doc.followUpFee ?? 0) > 0 && (
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    {t('Initial')}: {fmtCurrency(Number(doc.consultationFee ?? 0), 0)} · {t('Follow-Up')}: {fmtCurrency(Number(doc.followUpFee ?? 0), 0)}
                  </span>
                )}
              </div>
            );
          })()}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Date & Time</label>
              <Input type="datetime-local" className="mt-1" value={bookForm.scheduledAt} onChange={(e) => setBookForm((f) => ({ ...f, scheduledAt: e.target.value }))} />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Visit Type</label>
              <Select className="mt-1" value={bookForm.visitType} onChange={(e) => setBookForm((f) => ({ ...f, visitType: e.target.value }))}>
                <option value="FOLLOW_UP">Follow-Up</option>
                <option value="OPD">OPD Consultation</option>
                <option value="PROCEDURE">Procedure</option>
                <option value="TELEHEALTH">Telehealth</option>
              </Select>
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Chief Complaint / Reason</label>
            <Input className="mt-1" placeholder="Consultation reason..." value={bookForm.reason} onChange={(e) => setBookForm((f) => ({ ...f, reason: e.target.value }))} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setBookOpen(false)}>Cancel</Button>
            <Button
              onClick={() => bookApptMut.mutate()}
              disabled={bookApptMut.isPending || !bookForm.patientId || !bookForm.doctorId || Boolean(bookConflict.doctorOverlap)}
            >
              {bookApptMut.isPending ? 'Booking...' : 'Book & Issue Token'}
            </Button>
          </div>
        </div>
      </QuickModal>
      )}

      {/* Issue Visitor Pass Modal */}
      {visitorOpen && (
      <QuickModal onClose={() => setVisitorOpen(false)} title="Issue Visitor Security Pass">
        <div className="space-y-3">
          {visErr && (
            <div className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/50 p-2.5 text-xs text-rose-700 dark:text-rose-200">
              {visErr}
            </div>
          )}
          <PhotoUploader
            category="visitors"
            label="Visitor Photo (Optional)"
            value={visForm.photoUrl}
            onChange={(url) => setVisForm((f) => ({ ...f, photoUrl: url ?? '' }))}
          />
          <div>
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Visitor Name *</label>
            <Input className="mt-1" value={visForm.visitorName} onChange={(e) => setVisForm((f) => ({ ...f, visitorName: e.target.value }))} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Visiting Patient / Ward *</label>
              <Input className="mt-1" placeholder="e.g., Ward A Bed 03" value={visForm.visiting} onChange={(e) => setVisForm((f) => ({ ...f, visiting: e.target.value }))} />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Badge Number</label>
              <Input className="mt-1" placeholder="Auto-generated if empty" value={visForm.badgeNumber} onChange={(e) => setVisForm((f) => ({ ...f, badgeNumber: e.target.value }))} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setVisitorOpen(false)}>Cancel</Button>
            <Button onClick={() => issueVisitorMut.mutate()} disabled={issueVisitorMut.isPending || !visForm.visitorName.trim() || !visForm.visiting.trim()}>
              {issueVisitorMut.isPending ? 'Issuing...' : 'Issue Pass'}
            </Button>
          </div>
        </div>
      </QuickModal>
      )}

      {/* Receipt Preview Modal */}
      {receiptInv && (
      <QuickModal onClose={() => setReceiptInv(null)} title={`Receipt · ${receiptInv.invoiceCode ?? ''}`}>
        {receiptInv && (
          <div className="space-y-3 text-xs">
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3 flex justify-between">
              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  {receiptInv.patient?.firstName} {receiptInv.patient?.lastName}
                </p>
                <p className="text-slate-500">{receiptInv.patient?.patientCode} · {isBn ? 'ইস্যু:' : 'Issued'} {fmtDateOnly(receiptInv.createdAt)}</p>
              </div>
              <Badge tone={receiptInv.status === 'PAID' ? 'emerald' : 'amber'}>{fmtEnum(receiptInv.status)}</Badge>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {(receiptInv.items ?? []).map((it: any) => (
                <div key={it.id} className="py-1.5 flex justify-between">
                  <span>{it.description} × {tn(it.quantity)}</span>
                  <span className="font-mono tabular-nums">{fmtCurrency(Number(it.totalPrice ?? it.unitPrice * it.quantity))}</span>
                </div>
              ))}
            </div>
            <div className="border-t border-slate-200 dark:border-slate-800 pt-2 space-y-1">
              <div className="flex justify-between font-medium"><span>{t('Total')}</span><span className="font-mono tabular-nums">{fmtCurrency(receiptInv.totalAmount)}</span></div>
              <div className="flex justify-between text-emerald-600"><span>{t('Paid')}</span><span className="font-mono tabular-nums">{fmtCurrency(receiptInv.paidAmount)}</span></div>
              <div className="flex justify-between font-bold"><span>{t('Balance Due')}</span><span className="font-mono tabular-nums">{fmtCurrency(receiptInv.balanceDue)}</span></div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => downloadAuthFile(`/billing/invoices/${receiptInv.id}/pdf`, `${receiptInv.invoiceCode}.pdf`)}>
                <FileDown className="h-3.5 w-3.5" /> {t('Download PDF')}
              </Button>
              <Button onClick={() => setReceiptInv(null)}>{t('Close')}</Button>
            </div>
          </div>
        )}
      </QuickModal>
      )}

      {/* Collect Payment Modal */}
      {payInv && (
      <QuickModal onClose={() => setPayInv(null)} title={`Collect Payment · ${payInv.invoiceCode ?? ''}`}>
        {payInv && (
          <div className="space-y-3">
            <div className="text-xs text-slate-600 dark:text-slate-300">
              {t('Patient')}: <span className="font-semibold">{payInv.patient?.firstName} {payInv.patient?.lastName}</span> · {t('Due')} <span className="font-mono font-semibold">{fmtCurrency(payInv.balanceDue)}</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Amount (BDT ৳)</label>
                <Input type="number" step="0.01" className="mt-1" value={payForm.amount} onChange={(e) => setPayForm((f) => ({ ...f, amount: e.target.value }))} />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Method</label>
                <Select className="mt-1" value={payForm.method} onChange={(e) => setPayForm((f) => ({ ...f, method: e.target.value }))}>
                  <option value="CASH">Cash</option>
                  <option value="CARD">Card / POS</option>
                  <option value="MOBILE">bKash / Mobile Banking</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                </Select>
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Transaction Reference</label>
              <Input className="mt-1" placeholder="Optional POS / Txn ID..." value={payForm.reference} onChange={(e) => setPayForm((f) => ({ ...f, reference: e.target.value }))} />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setPayInv(null)}>Cancel</Button>
              <Button onClick={() => recordPayMut.mutate()} disabled={recordPayMut.isPending || Number(payForm.amount) <= 0}>
                {recordPayMut.isPending ? 'Recording...' : 'Record Payment'}
              </Button>
            </div>
          </div>
        )}
      </QuickModal>
      )}
    </div>
  );
}
