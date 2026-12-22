import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  Ambulance,
  BedDouble,
  FlaskConical,
  Scan,
  Scissors,
  Siren,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useLanguage } from '../../i18n/LanguageContext';
import { fmtDateTime, fmtEnum, type BadgeTone } from '../../lib/utils';
import { Badge, Button, Card, Skeleton } from '../../components/ui/Primitives';

interface OperationsData {
  kpis: {
    totalBeds: number;
    occupiedBeds: number;
    availableBeds: number;
    turnoverBeds: number;
    activeAdmissions: number;
    erActive: number;
    erCritical: number;
    otActive: number;
    otInUse: number;
    otTotal: number;
    ambulancesAvailable: number;
    ambulancesTotal: number;
    labBacklog: number;
    radBacklog: number;
  };
  wardBreakdown: {
    id: string;
    name: string;
    wardType: string;
    floor: string;
    capacity: number;
    totalBeds: number;
    occupied: number;
    available: number;
    turnover: number;
    occupancyPct: number;
  }[];
  emergencyQueue: {
    id: string;
    patientName: string;
    triageLevel: string;
    chiefComplaint: string;
    status: string;
    bedRef: string | null;
    arrivedAt: string;
  }[];
  theaters: {
    id: string;
    name: string;
    specialty: string;
    status: string;
  }[];
  surgeries: {
    id: string;
    procedureName: string;
    scheduledAt: string;
    durationMin: number;
    status: string;
    patient: { firstName: string; lastName: string; patientCode: string };
    theater: { name: string; specialty: string };
  }[];
  ambulances: {
    id: string;
    plateNumber: string;
    vehicleType: string;
    driverName: string | null;
    status: string;
  }[];
  pendingLabOrders: {
    id: string;
    orderCode: string;
    priority: string;
    status: string;
    orderedAt: string;
    patient: { firstName: string; lastName: string; patientCode: string };
    items: { id: string }[];
  }[];
  pendingRadiologyOrders: {
    id: string;
    modality: string;
    studyName: string;
    status: string;
    createdAt: string;
    patient: { firstName: string; lastName: string; patientCode: string };
  }[];
}

function triageTone(level: string): BadgeTone {
  switch (level.toUpperCase()) {
    case 'RED':
      return 'rose';
    case 'ORANGE':
      return 'orange';
    case 'YELLOW':
      return 'amber';
    case 'GREEN':
      return 'emerald';
    default:
      return 'neutral';
  }
}

function fleetTone(status: string): BadgeTone {
  switch (status.toUpperCase()) {
    case 'AVAILABLE':
      return 'emerald';
    case 'DISPATCHED':
    case 'IN_USE':
      return 'amber';
    case 'MAINTENANCE':
      return 'rose';
    default:
      return 'neutral';
  }
}

function priorityTone(priority: string): BadgeTone {
  switch (priority.toUpperCase()) {
    case 'STAT':
      return 'rose';
    case 'URGENT':
      return 'amber';
    default:
      return 'blue';
  }
}

export function OperationsOverviewPage() {
  const navigate = useNavigate();
  const { t, tn } = useLanguage();
  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard-operations'],
    queryFn: () => apiFetch<OperationsData>('/dashboard/operations'),
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
        <div className="grid lg:grid-cols-2 gap-4">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return <Card className="p-6 text-rose-600">{t('Unable to load operations overview.')}</Card>;
  }

  const { kpis } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{t('Operations Overview')}</h1>
          <p className="text-sm text-slate-500">
            {t('Live ward capacity, emergency triage, OT schedule, ambulance fleet, and diagnostic bottlenecks.')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => navigate('/wards')}>
            <BedDouble className="h-4 w-4" /> {t('Wards & Beds')}
          </Button>
          <Button variant="secondary" onClick={() => navigate('/emergency')}>
            <Siren className="h-4 w-4" /> {t('Emergency Board')}
          </Button>
          <Button variant="secondary" onClick={() => navigate('/surgery')}>
            <Scissors className="h-4 w-4" /> {t('Operation Theater (OT)')}
          </Button>
        </div>
      </div>

      {/* Operational KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-500">{t('Available Beds')}</p>
            <p className="text-2xl font-bold tabular-nums mt-1 text-emerald-600">
              {tn(kpis.availableBeds)}{' '}
              <span className="text-sm font-normal text-slate-400">/ {tn(kpis.totalBeds)}</span>
            </p>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {tn(kpis.occupiedBeds)} {t('occupied')} · {tn(kpis.turnoverBeds)} {t('turnover')}
            </p>
          </div>
          <div className="h-10 w-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center text-emerald-600 shrink-0">
            <BedDouble className="h-5 w-5" />
          </div>
        </Card>

        <Card className="p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-500">{t('ER Triage Queue')}</p>
            <p className="text-2xl font-bold tabular-nums mt-1 text-rose-600">{tn(kpis.erActive)}</p>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {tn(kpis.erCritical)} {t('Red / Orange priority')}
            </p>
          </div>
          <div className="h-10 w-10 rounded-lg bg-rose-50 dark:bg-rose-950/60 flex items-center justify-center text-rose-600 shrink-0">
            <Siren className="h-5 w-5" />
          </div>
        </Card>

        <Card className="p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-500">{t('OT & Surgeries')}</p>
            <p className="text-2xl font-bold tabular-nums mt-1">{tn(kpis.otActive)}</p>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {tn(kpis.otInUse)} / {tn(kpis.otTotal)} {t('theaters in use')}
            </p>
          </div>
          <div className="h-10 w-10 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 flex items-center justify-center text-indigo-600 shrink-0">
            <Scissors className="h-5 w-5" />
          </div>
        </Card>

        <Card className="p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-500">{t('Ambulance Readiness')}</p>
            <p className="text-2xl font-bold tabular-nums mt-1">
              {tn(kpis.ambulancesAvailable)}{' '}
              <span className="text-sm font-normal text-slate-400">/ {tn(kpis.ambulancesTotal)}</span>
            </p>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {tn(kpis.labBacklog)} {t('Lab')} · {tn(kpis.radBacklog)} {t('Radiology pending')}
            </p>
          </div>
          <div className="h-10 w-10 rounded-lg bg-amber-50 dark:bg-amber-950/60 flex items-center justify-center text-amber-600 shrink-0">
            <Ambulance className="h-5 w-5" />
          </div>
        </Card>
      </div>

      {/* Ward Occupancy + ER Triage */}
      <div className="grid lg:grid-cols-2 gap-5 items-start">
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BedDouble className="h-4 w-4 text-emerald-600" />
              <h2 className="font-semibold text-slate-900 dark:text-white">{t('Ward & Bed Breakdown')}</h2>
            </div>
            <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
              {tn(kpis.activeAdmissions)} {t('active admissions')}
            </span>
          </div>

          <div className="space-y-3">
            {data.wardBreakdown.map((w) => (
              <div key={w.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">{w.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {fmtEnum(w.wardType)} · {(() => {
                        const cleaned = String(w.floor ?? '').replace(/^floor\s+/i, '').trim();
                        if (!cleaned) return `${t('Floor')} —`;
                        return /floor/i.test(cleaned) ? cleaned : `${cleaned} ${t('Floor')}`;
                      })()}
                    </p>
                  </div>
                  <Badge tone={w.occupancyPct >= 85 ? 'rose' : w.occupancyPct >= 60 ? 'amber' : 'emerald'}>
                    {tn(w.occupancyPct)}% {t('Full')}
                  </Badge>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      w.occupancyPct >= 85 ? 'bg-rose-500' : w.occupancyPct >= 60 ? 'bg-amber-500' : 'bg-emerald-600'
                    }`}
                    style={{ width: `${Math.min(100, w.occupancyPct)}%` }}
                  />
                </div>
                <div className="flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                  <span>{t('Occupied')}: <strong>{tn(w.occupied)}</strong></span>
                  <span>{t('Available')}: <strong className="text-emerald-600">{tn(w.available)}</strong></span>
                  <span>{t('Turnover')}: <strong>{tn(w.turnover)}</strong></span>
                </div>
              </div>
            ))}
            {data.wardBreakdown.length === 0 && (
              <p className="text-sm text-slate-400 text-center py-6">{t('No wards configured.')}</p>
            )}
          </div>
        </Card>

        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Siren className="h-4 w-4 text-rose-600" />
              <h2 className="font-semibold text-slate-900 dark:text-white">{t('Live ER Triage Queue')}</h2>
            </div>
            <Button variant="ghost" className="text-xs px-2 py-1" onClick={() => navigate('/emergency')}>
              {t('Open Board')}
            </Button>
          </div>
          {data.emergencyQueue.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-8 border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
              {t('No active emergency cases right now.')}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2 pr-2 font-medium whitespace-nowrap">{t('Triage')}</th>
                    <th className="py-2 pr-2 font-medium whitespace-nowrap">{t('Patient')}</th>
                    <th className="py-2 pr-2 font-medium whitespace-nowrap">{t('Complaint')}</th>
                    <th className="py-2 font-medium whitespace-nowrap">{t('Status')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.emergencyQueue.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2 pr-2 whitespace-nowrap">
                        <Badge tone={triageTone(c.triageLevel)}>{fmtEnum(c.triageLevel)}</Badge>
                      </td>
                      <td className="py-2 pr-2">
                        <p className="font-medium text-slate-900 dark:text-white whitespace-nowrap">{c.patientName}</p>
                        <p className="text-[11px] text-slate-400 tabular-nums">{fmtDateTime(c.arrivedAt)}</p>
                      </td>
                      <td className="py-2 pr-2 max-w-[180px] truncate text-slate-600 dark:text-slate-300">
                        {c.chiefComplaint}
                      </td>
                      <td className="py-2 whitespace-nowrap">
                        <Badge tone="blue">{fmtEnum(c.status)}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {/* OT Schedule + Ambulance Fleet */}
      <div className="grid lg:grid-cols-2 gap-5 items-start">
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Scissors className="h-4 w-4 text-indigo-600" />
              <h2 className="font-semibold text-slate-900 dark:text-white">{t('Operating Theater Schedule')}</h2>
            </div>
            <Button variant="ghost" className="text-xs px-2 py-1" onClick={() => navigate('/surgery')}>
              {t('Manage OT')}
            </Button>
          </div>
          {data.theaters.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {data.theaters.map((th) => (
                <div
                  key={th.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-1.5 flex items-center gap-2 text-xs"
                >
                  <span className="font-semibold text-slate-800 dark:text-slate-100">{th.name}</span>
                  <Badge tone={fleetTone(th.status)}>{fmtEnum(th.status)}</Badge>
                </div>
              ))}
            </div>
          )}
          {data.surgeries.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-6">{t('No active or scheduled surgeries.')}</p>
          ) : (
            <div className="space-y-2">
              {data.surgeries.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-white">{s.procedureName}</p>
                    <p className="text-slate-500">
                      {s.patient.firstName} {s.patient.lastName} · {s.theater.name} · {fmtDateTime(s.scheduledAt)}
                    </p>
                  </div>
                  <Badge tone={s.status === 'IN_PROGRESS' ? 'amber' : 'indigo'}>{fmtEnum(s.status)}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Ambulance className="h-4 w-4 text-amber-600" />
              <h2 className="font-semibold text-slate-900 dark:text-white">{t('Ambulance Fleet Readiness')}</h2>
            </div>
            <Button variant="ghost" className="text-xs px-2 py-1" onClick={() => navigate('/ambulances')}>
              {t('Dispatch')}
            </Button>
          </div>
          {data.ambulances.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-6">{t('No ambulances registered.')}</p>
          ) : (
            <div className="grid sm:grid-cols-2 gap-3">
              {data.ambulances.map((amb) => (
                <div
                  key={amb.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex flex-col gap-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-slate-900 dark:text-white">{amb.plateNumber}</span>
                    <Badge tone={fleetTone(amb.status)}>{fmtEnum(amb.status)}</Badge>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">{fmtEnum(amb.vehicleType)} Unit</p>
                  <p className="text-slate-400">{amb.driverName || t('Unassigned driver')}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Diagnostic Bottlenecks */}
      <div className="grid lg:grid-cols-2 gap-5 items-start">
        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-emerald-600" />
              <h2 className="font-semibold text-slate-900 dark:text-white">{t('Laboratory Bottlenecks')}</h2>
            </div>
            <Button variant="ghost" className="text-xs px-2 py-1" onClick={() => navigate('/lab')}>
              {t('Open LIS')}
            </Button>
          </div>
          {data.pendingLabOrders.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-6">{t('No pending lab orders.')}</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {data.pendingLabOrders.map((lab) => (
                <div key={lab.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-white truncate">
                      <span className="font-mono text-slate-500 mr-1.5">{lab.orderCode}</span>
                      {lab.patient.firstName} {lab.patient.lastName}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {tn(lab.items.length)} {t(lab.items.length === 1 ? 'test' : 'tests')} · {fmtDateTime(lab.orderedAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Badge tone={priorityTone(lab.priority)}>{fmtEnum(lab.priority)}</Badge>
                    <Badge tone="neutral">{fmtEnum(lab.status)}</Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Scan className="h-4 w-4 text-blue-600" />
              <h2 className="font-semibold text-slate-900 dark:text-white">{t('Radiology Queue')}</h2>
            </div>
            <Button variant="ghost" className="text-xs px-2 py-1" onClick={() => navigate('/radiology')}>
              {t('Open RIS')}
            </Button>
          </div>
          {data.pendingRadiologyOrders.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-6">{t('No pending imaging orders.')}</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {data.pendingRadiologyOrders.map((rad) => (
                <div key={rad.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-white truncate">
                      <Activity className="inline h-3 w-3 mr-1 text-slate-400" />
                      {rad.studyName}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {rad.patient.firstName} {rad.patient.lastName} · {fmtEnum(rad.modality)} · {fmtDateTime(rad.createdAt)}
                    </p>
                  </div>
                  <Badge tone="blue">{fmtEnum(rad.status)}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
