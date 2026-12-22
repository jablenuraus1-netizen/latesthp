import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
  Legend,
  CartesianGrid,
} from 'recharts';
import { apiFetch } from '../../lib/api';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  appointmentStatusTone,
  fmtCurrency,
  fmtDateTime,
  fmtDoctorName,
  fmtEnum,
  fmtNumber,
} from '../../lib/utils';
import { Badge, Card, Skeleton } from '../../components/ui/Primitives';

interface DashboardData {
  kpis: {
    totalPatients: number;
    activeStaff: number;
    todayAppointments: number;
    totalAppointments: number;
    activeAdmissions: number;
    occupancyRate: number;
    totalRevenue: number;
    pendingLabs: number;
    activeEmergency: number;
  };
  alerts: { id: string; label: string; count: number; severity: string }[];
  charts: {
    revenueTrend: { month: string; revenue: number; expenses: number }[];
    appointmentsByStatus: { name: string; value: number }[];
    bedDistribution: { name: string; value: number }[];
  };
  upcomingAppointments: {
    id: string;
    scheduledAt: string;
    status: string;
    patient: { firstName: string; lastName: string; patientCode: string };
    doctor: { firstName: string; lastName: string };
  }[];
}

const STATUS_CHART_COLORS: Record<string, string> = {
  scheduled: '#3b82f6',   // blue
  confirmed: '#14b8a6',   // teal
  'checked in': '#f59e0b', // amber
  'in progress': '#6366f1', // indigo
  completed: '#10b981',   // emerald
  cancelled: '#f43f5e',   // rose
  'no show': '#e11d48',   // rose-600
};

const FALLBACK_COLORS = ['#3b82f6', '#14b8a6', '#f59e0b', '#6366f1', '#10b981', '#f43f5e', '#64748b'];

function getStatusColor(name: string, index: number) {
  const key = name.trim().toLowerCase().replace(/_/g, ' ');
  return STATUS_CHART_COLORS[key] ?? FALLBACK_COLORS[index % FALLBACK_COLORS.length];
}

export function DashboardPage() {
  const { t, tn, isBn } = useLanguage();
  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard-summary'],
    queryFn: () => apiFetch<DashboardData>('/dashboard/summary'),
  });

  if (isLoading) {
    return (
      <div className="grid sm:grid-cols-3 gap-4">
        {Array.from({ length: 9 }).map((_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
    );
  }
  if (error || !data) {
    return <Card className="p-6 text-rose-600">{t('Unable to load dashboard KPIs.')}</Card>;
  }

  const kpiCards = [
    { label: t('Total Patients'), value: fmtNumber(data.kpis.totalPatients) },
    { label: t('Active Staff'), value: fmtNumber(data.kpis.activeStaff) },
    { label: t("Today's Appointments"), value: fmtNumber(data.kpis.todayAppointments) },
    { label: t('Total Appointments'), value: fmtNumber(data.kpis.totalAppointments) },
    { label: t('Active Admissions'), value: fmtNumber(data.kpis.activeAdmissions) },
    { label: t('Bed Occupancy'), value: `${tn(data.kpis.occupancyRate)}%` },
    { label: t('Revenue Collected'), value: fmtCurrency(data.kpis.totalRevenue) },
    { label: t('Pending Lab Orders'), value: fmtNumber(data.kpis.pendingLabs) },
    { label: t('Emergency Queue'), value: fmtNumber(data.kpis.activeEmergency) },
  ];

  const totalRevenueSum = data.charts.revenueTrend.reduce((acc, r) => acc + Number(r.revenue || 0), 0);
  const totalExpensesSum = data.charts.revenueTrend.reduce((acc, r) => acc + Number(r.expenses || 0), 0);
  const netMarginPct =
    totalRevenueSum > 0 ? Math.round(((totalRevenueSum - totalExpensesSum) / totalRevenueSum) * 100) : 0;

  const statusRows = data.charts.appointmentsByStatus.map((row, idx) => ({
    ...row,
    label: fmtEnum(row.name),
    color: getStatusColor(row.name, idx),
  }));
  const statusTotal = statusRows.reduce((acc, r) => acc + Number(r.value || 0), 0);
  const activeStatusSlices = statusRows.filter((r) => r.value > 0);

  const bedTotal = data.charts.bedDistribution.reduce((acc, b) => acc + Number(b.value || 0), 0);
  const bedRows = data.charts.bedDistribution.map((b) => ({
    ...b,
    isOccupied: /occupied/i.test(b.name),
    label: fmtEnum(b.name),
    pct: bedTotal > 0 ? Math.round((Number(b.value || 0) / bedTotal) * 100) : 0,
  }));
  const maxBedValue = Math.max(bedTotal, ...bedRows.map((b) => Number(b.value || 0)), 3);
  const bedTickStep = Math.max(3, Math.ceil(maxBedValue / 5 / 3) * 3);
  const bedYAxisMax = Math.ceil(maxBedValue / bedTickStep) * bedTickStep;
  const bedYAxisTicks = Array.from(
    { length: Math.floor(bedYAxisMax / bedTickStep) + 1 },
    (_, i) => i * bedTickStep,
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{t('Executive Dashboard')}</h1>
        <p className="text-sm text-slate-500">{t('Live hospital operations, clinical load, and financial performance.')}</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        {kpiCards.map((k) => (
          <Card key={k.label} className="p-5">
            <p className="text-xs font-medium text-slate-500">{k.label}</p>
            <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">{k.value}</p>
          </Card>
        ))}
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <Card className="p-5 lg:col-span-2 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="font-semibold text-slate-900 dark:text-white">{t('Revenue vs Expenses Trend')}</h2>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
                {t('Revenue')}: <strong className="text-slate-900 dark:text-white tabular-nums">{fmtCurrency(totalRevenueSum)}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span className="h-2.5 w-2.5 rounded-full bg-slate-500" />
                {t('Expenses')}: <strong className="text-slate-900 dark:text-white tabular-nums">{fmtCurrency(totalExpensesSum)}</strong>
              </span>
              <Badge tone={netMarginPct >= 0 ? 'emerald' : 'rose'}>
                {t('Net Margin')}: {tn(netMarginPct)}%
              </Badge>
            </div>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.charts.revenueTrend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} tickFormatter={(v) => `৳${tn(Math.round(Number(v) / 1000))}${isBn ? 'হাজার' : 'k'}`} />
                <Tooltip
                  formatter={(value: number | string, name: string) => [fmtCurrency(Number(value)), t(fmtEnum(name))]}
                  contentStyle={{ borderRadius: 8, borderColor: '#e2e8f0', fontSize: 12 }}
                />
                <Legend formatter={(v) => t(fmtEnum(String(v)))} wrapperStyle={{ fontSize: 12 }} />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  name={t('Revenue')}
                  stroke="#059669"
                  strokeWidth={2}
                  fill="#a7f3d0"
                  fillOpacity={0.55}
                />
                <Area
                  type="monotone"
                  dataKey="expenses"
                  name={t('Expenses')}
                  stroke="#64748b"
                  strokeWidth={2}
                  fill="#cbd5e1"
                  fillOpacity={0.45}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h2 className="font-semibold text-slate-900 dark:text-white">{t('Appointments by Status')}</h2>
            <span className="text-xs text-slate-500 font-medium tabular-nums">{t(`${statusTotal} total`)}</span>
          </div>
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={activeStatusSlices.length > 0 ? activeStatusSlices : statusRows}
                  dataKey="value"
                  nameKey="label"
                  innerRadius={42}
                  outerRadius={70}
                  paddingAngle={2}
                >
                  {(activeStatusSlices.length > 0 ? activeStatusSlices : statusRows).map((entry) => (
                    <Cell key={entry.label} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value: number | string, name: string) => {
                    const num = Number(value);
                    const pct = statusTotal > 0 ? ((num / statusTotal) * 100).toFixed(1) : '0.0';
                    return [`${fmtNumber(num)} (${tn(pct)}%)`, name];
                  }}
                  contentStyle={{ borderRadius: 8, borderColor: '#e2e8f0', fontSize: 12 }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 space-y-1.5 text-xs">
            {statusRows.map((row) => {
              const pct = statusTotal > 0 ? ((Number(row.value) / statusTotal) * 100).toFixed(1) : '0.0';
              return (
                <div key={row.label} className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: row.color }} />
                    {row.label}
                  </span>
                  <span className="font-medium text-slate-900 dark:text-white tabular-nums">
                    {fmtNumber(row.value)} <span className="text-slate-400 font-normal">({tn(pct)}%)</span>
                  </span>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <Card className="p-5 flex flex-col gap-5">
          <div>
            <h2 className="font-semibold text-slate-900 dark:text-white mb-3">{t('Critical Alerts')}</h2>
            <div className="space-y-2.5">
              {data.alerts.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 p-3"
                >
                  <span className="text-sm text-slate-700 dark:text-slate-200">{t(a.label)}</span>
                  <Badge tone={a.severity === 'critical' ? 'rose' : a.severity === 'warning' ? 'amber' : 'blue'}>
                    {a.count}
                  </Badge>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {t('Bed Availability (Occupied vs Available)')}
              </h3>
              <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap shrink-0">{t(`${bedTotal} beds`)}</span>
            </div>
            <div className="flex flex-wrap gap-3 text-xs text-slate-600 dark:text-slate-300 mb-2">
              {bedRows.map((b) => (
                <span key={b.label} className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-sm"
                    style={{ backgroundColor: b.isOccupied ? '#059669' : '#94a3b8' }}
                  />
                  {b.label}: <strong className="text-slate-900 dark:text-white tabular-nums">{fmtNumber(b.value)}</strong> ({tn(b.pct)}%)
                </span>
              ))}
            </div>
            <div className="h-36">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={bedRows} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                  <YAxis
                    tick={{ fontSize: 12 }}
                    allowDecimals={false}
                    domain={[0, bedYAxisMax]}
                    ticks={bedYAxisTicks}
                  />
                  <Tooltip
                    formatter={(value: number | string) => {
                      const num = Number(value);
                      const pct = bedTotal > 0 ? Math.round((num / bedTotal) * 100) : 0;
                      return [`${fmtNumber(num)} (${tn(pct)}%)`, t('Total')];
                    }}
                    contentStyle={{ borderRadius: 8, borderColor: '#e2e8f0', fontSize: 12 }}
                  />
                  <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                    {bedRows.map((b) => (
                      <Cell key={b.label} fill={b.isOccupied ? '#059669' : '#94a3b8'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Card>

        <Card className="p-5 lg:col-span-2">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="font-semibold text-slate-900 dark:text-white">{t('Upcoming Appointments')}</h2>
            <span className="text-xs text-slate-500">{t('Current & future active visits')}</span>
          </div>
          {data.upcomingAppointments.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
              {t('No upcoming appointments scheduled from today onward.')}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pr-3 whitespace-nowrap">{t('Patient')}</th>
                    <th className="py-2 pr-3 whitespace-nowrap">{t('Doctor')}</th>
                    <th className="py-2 pr-3 whitespace-nowrap">{t('Scheduled')}</th>
                    <th className="py-2 whitespace-nowrap">{t('Status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.upcomingAppointments.map((a) => (
                    <tr key={a.id} className="border-b border-slate-100 dark:border-slate-800/60">
                      <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-white">
                        {a.patient.firstName} {a.patient.lastName}{' '}
                        <span className="text-xs font-mono text-slate-400">({a.patient.patientCode})</span>
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700 dark:text-slate-300">{fmtDoctorName(a.doctor)}</td>
                      <td className="py-2.5 pr-3 whitespace-nowrap text-slate-600 dark:text-slate-300 tabular-nums">
                        {fmtDateTime(a.scheduledAt)}
                      </td>
                      <td className="py-2.5">
                        <Badge tone={appointmentStatusTone(a.status)}>{fmtEnum(a.status)}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
