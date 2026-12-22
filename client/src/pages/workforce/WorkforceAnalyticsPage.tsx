import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight, Download, Printer } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { Button, Card, Select } from '../../components/ui/Primitives';
import { downloadCsvFile, fmtCurrency, fmtDateOnly } from '../../lib/utils';

const PIE_COLORS = ['#059669', '#0ea5e9', '#f59e0b', '#e11d48'];

export function WorkforceAnalyticsPage() {
  const [days, setDays] = useState(14);

  const { data, isLoading } = useQuery<any>({
    queryKey: ['enterprise', 'workforce-analytics', days],
    queryFn: () => apiFetch(`/enterprise/workforce-analytics?days=${days}`),
  });

  const kpis = data?.kpis ?? {};
  const headcountByDept: any[] = data?.headcountByDept ?? [];
  const attendanceTrend: any[] = data?.attendanceTrend ?? [];
  const payrollBreakdown: any[] = data?.payrollBreakdown ?? [];

  const handleExportCsv = () => {
    downloadCsvFile(
      `workforce-analytics-${days}d.csv`,
      ['Department', 'Code', 'Headcount', 'Budget'],
      headcountByDept.map((d) => [d.department, d.code, d.count, Number(d.budget ?? 0).toFixed(2)]),
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Workforce Analytics</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Executive view of headcount distribution, attendance &amp; overtime trends, payroll structure, and compliance readiness.
          </p>
        </div>
        <div className="flex items-center gap-2 print:hidden">
          <Select value={String(days)} onChange={(e) => setDays(Number(e.target.value))} className="w-36">
            <option value="7">Last 7 Days</option>
            <option value="14">Last 14 Days</option>
            <option value="30">Last 30 Days</option>
            <option value="90">Last 90 Days</option>
          </Select>
          <Button variant="secondary" onClick={handleExportCsv}>
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Button variant="secondary" onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> Print / PDF
          </Button>
        </div>
      </div>

      {isLoading ? (
        <Card className="p-8 text-center text-sm text-slate-500">Loading workforce analytics...</Card>
      ) : (
        <>
          {/* KPI Strip with Drill-Down Links */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Link to="/employees" className="group">
              <Card className="p-4 h-full hover:border-emerald-400 transition">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>Active Headcount</span>
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-60 group-hover:text-emerald-600" />
                </div>
                <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{kpis.activeHeadcount ?? 0}</p>
                <p className="text-[11px] text-slate-500 mt-0.5">{kpis.onLeaveCount ?? 0} currently on leave</p>
              </Card>
            </Link>
            <Link to="/attendance" className="group">
              <Card className="p-4 h-full hover:border-emerald-400 transition">
                <div className="flex items-center justify-between text-xs font-medium text-emerald-600">
                  <span>Attendance Rate ({days}d)</span>
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-60" />
                </div>
                <p className="text-2xl font-bold text-emerald-600 mt-1">{kpis.attendanceRate ?? 0}%</p>
                <p className="text-[11px] text-slate-500 mt-0.5">{kpis.presentMarks ?? 0} present check-ins</p>
              </Card>
            </Link>
            <Link to="/payroll" className="group">
              <Card className="p-4 h-full hover:border-emerald-400 transition">
                <div className="flex items-center justify-between text-xs font-medium text-blue-600">
                  <span>Gross Payroll</span>
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-60" />
                </div>
                <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{fmtCurrency(kpis.grossPayroll ?? 0)}</p>
                <p className="text-[11px] text-slate-500 mt-0.5">Net: {fmtCurrency(kpis.netPayroll ?? 0)}</p>
              </Card>
            </Link>
            <Link to="/credentialing" className="group">
              <Card className="p-4 h-full hover:border-emerald-400 transition">
                <div className="flex items-center justify-between text-xs font-medium text-indigo-600">
                  <span>Compliance Readiness</span>
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-60" />
                </div>
                <p className="text-2xl font-bold text-indigo-600 mt-1">{kpis.verifiedCredentials ?? 0}</p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Verified creds · {kpis.completedTrainings ?? 0} trainings done
                </p>
              </Card>
            </Link>
          </div>

          {/* Charts Row 1 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="p-4">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Headcount by Department</h2>
                  <p className="text-xs text-slate-500">Active staff distribution across hospital units</p>
                </div>
                <Link to="/departments" className="text-xs text-emerald-600 hover:underline">Manage →</Link>
              </div>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={headcountByDept} margin={{ top: 8, right: 12, left: -12, bottom: 48 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="code" tick={{ fontSize: 11 }} angle={-35} textAnchor="end" interval={0} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip
                      formatter={(val: any) => [val, 'Staff']}
                      labelFormatter={(code) => headcountByDept.find((d) => d.code === code)?.department ?? code}
                    />
                    <Bar dataKey="count" name="Staff Count" fill="#059669" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Payroll Cost Breakdown</h2>
                  <p className="text-xs text-slate-500">Base salary, allowances, overtime, and deductions</p>
                </div>
                <Link to="/payroll" className="text-xs text-emerald-600 hover:underline">Details →</Link>
              </div>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={payrollBreakdown}
                      dataKey="amount"
                      nameKey="category"
                      cx="50%"
                      cy="45%"
                      innerRadius={52}
                      outerRadius={88}
                      paddingAngle={2}
                    >
                      {payrollBreakdown.map((_, idx) => (
                        <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val: any) => fmtCurrency(Number(val))} />
                    <Legend verticalAlign="bottom" height={36} wrapperStyle={{ fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          {/* Attendance & Overtime Trend */}
          <Card className="p-4">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Attendance &amp; Overtime Trend ({days} days)</h2>
                <p className="text-xs text-slate-500">Daily present, late, and leave counts overlaid with total overtime hours</p>
              </div>
              <Link to="/attendance" className="text-xs text-emerald-600 hover:underline">Attendance →</Link>
            </div>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={attendanceTrend} margin={{ top: 8, right: 16, left: -12, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tickFormatter={(v) => fmtDateOnly(v).replace(/,\s*\d{4}$/, '')} tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="left" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} />
                  <Tooltip labelFormatter={(v) => fmtDateOnly(v)} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar yAxisId="left" dataKey="present" name="Present" stackId="a" fill="#059669" />
                  <Bar yAxisId="left" dataKey="late" name="Late" stackId="a" fill="#f59e0b" />
                  <Bar yAxisId="left" dataKey="leave" name="Leave" stackId="a" fill="#94a3b8" />
                  <Line yAxisId="right" type="monotone" dataKey="overtime" name="Overtime (hrs)" stroke="#2563eb" strokeWidth={2} dot={{ r: 3 }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
