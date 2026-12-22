import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { useLanguage } from '../../i18n/LanguageContext';
import { Badge, Card, Skeleton } from '../../components/ui/Primitives';
import { fmtCurrency, fmtDateOnly, fmtDoctorName, fmtEnum, fmtNumber } from '../../lib/utils';

export function PortalPage() {
  const { t } = useLanguage();
  const { data: patient, isLoading } = useQuery<any>({
    queryKey: ['portal-preview'],
    queryFn: () => apiFetch('/system/portal'),
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Card className="p-5 space-y-2.5">
          <Skeleton className="h-3 w-36" />
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </Card>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <Card key={i} className="p-4 space-y-3">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </Card>
          ))}
        </div>
      </div>
    );
  }
  if (!patient) return <Card className="p-6 text-sm text-slate-400">{t('No patient record found for portal preview.')}</Card>;

  return (
    <div className="space-y-4">
      <Card className="p-5 bg-gradient-to-r from-emerald-600 to-emerald-700 text-white">
        <div>
          <p className="text-xs uppercase opacity-80">{t('Patient Portal Preview')}</p>
          <h1 className="text-2xl font-bold mt-1">{patient.firstName} {patient.lastName}</h1>
          <p className="text-sm opacity-90 mt-0.5">
            {patient.patientCode} &middot; {fmtEnum(patient.gender)} &middot; {t('Blood Group')}: {patient.bloodGroup ?? '—'} &middot; {patient.phone}
          </p>
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="p-4 space-y-2">
          <h2 className="font-semibold text-slate-900 dark:text-slate-100">
            {t('Appointments')} ({fmtNumber(patient.appointments?.length ?? 0)})
          </h2>
          {(patient.appointments ?? []).map((a: any) => (
            <div key={a.id} className="p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded text-xs flex justify-between items-center gap-2">
              <span className="tabular-nums">{fmtDateOnly(a.scheduledAt)} — {fmtDoctorName(a.doctor)}</span>
              <Badge tone={a.status === 'COMPLETED' ? 'emerald' : 'amber'}>{fmtEnum(a.status)}</Badge>
            </div>
          ))}
        </Card>

        <Card className="p-4 space-y-2">
          <h2 className="font-semibold text-slate-900 dark:text-slate-100">
            {t('Prescriptions')} ({fmtNumber(patient.prescriptions?.length ?? 0)})
          </h2>
          {(patient.prescriptions ?? []).map((rx: any) => (
            <div key={rx.id} className="p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded text-xs flex justify-between items-center gap-2">
              <span>{(rx.items ?? []).map((i: any) => i.medicineName).join(', ') || t('Medication')}</span>
              <Badge tone="blue">{fmtEnum(rx.status)}</Badge>
            </div>
          ))}
        </Card>

        <Card className="p-4 space-y-2">
          <h2 className="font-semibold text-slate-900 dark:text-slate-100">
            {t('Lab Orders')} ({fmtNumber(patient.labOrders?.length ?? 0)})
          </h2>
          {(patient.labOrders ?? []).map((l: any) => (
            <div key={l.id} className="p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded text-xs flex justify-between items-center gap-2">
              <span className="font-mono">{l.orderCode}</span>
              <Badge tone={l.status === 'COMPLETED' ? 'emerald' : 'amber'}>{fmtEnum(l.status)}</Badge>
            </div>
          ))}
        </Card>

        <Card className="p-4 space-y-2">
          <h2 className="font-semibold text-slate-900 dark:text-slate-100">
            {t('Invoices')} ({fmtNumber(patient.invoices?.length ?? 0)})
          </h2>
          {(patient.invoices ?? []).map((inv: any) => (
            <div key={inv.id} className="p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded text-xs flex justify-between items-center gap-2">
              <span className="font-mono tabular-nums">{inv.invoiceCode} — {fmtCurrency(Number(inv.totalAmount))}</span>
              <Badge tone={inv.status === 'PAID' ? 'emerald' : 'amber'}>{fmtEnum(inv.status)}</Badge>
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}
