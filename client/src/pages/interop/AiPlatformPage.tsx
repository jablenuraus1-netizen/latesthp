import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  Download,
  RefreshCw,
  Search,
  ShieldAlert,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { downloadCsvFile, fmtDateOnly, fmtDateTime, sortByNameAsc } from '../../lib/utils';

const DRIFT_TONE: Record<string, 'emerald' | 'amber' | 'indigo'> = {
  Stable: 'emerald',
  'Mild Drift': 'amber',
  'Retraining Queued': 'indigo',
};

const SEV_TONE: Record<string, 'rose' | 'amber' | 'blue'> = {
  High: 'rose',
  Moderate: 'amber',
  Low: 'blue',
};

const ALERT_STATUS_TONE: Record<string, 'amber' | 'emerald' | 'neutral'> = {
  Open: 'amber',
  Reviewed: 'emerald',
  Dismissed: 'neutral',
};

export function AiPlatformPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [sevFilter, setSevFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [modelFilter, setModelFilter] = useState('ALL');

  const { data, isLoading, isError, refetch } = useQuery<any>({
    queryKey: ['enterprise', 'ai-platform'],
    queryFn: () => apiFetch('/enterprise/ai-platform'),
  });

  const models: any[] = data?.models ?? [];
  const alerts: any[] = data?.alerts ?? [];
  const chartData: any[] = data?.chartData ?? [];
  const summary = data?.summary ?? {};

  const invalidate = () => qc.invalidateQueries({ queryKey: ['enterprise', 'ai-platform'] });

  const alertMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'Open' | 'Reviewed' | 'Dismissed' }) =>
      apiFetch(`/enterprise/ai-platform/alerts/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      invalidate();
      toast.success('Prediction alert status updated.');
    },
    onError: (e: any) => toast.error(e?.message || 'Unable to update alert'),
  });

  const filteredAlerts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return alerts.filter((a) => {
      if (sevFilter !== 'ALL' && a.severity !== sevFilter) return false;
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (modelFilter !== 'ALL' && a.modelName !== modelFilter) return false;
      if (!q) return true;
      return [a.patientName, a.patientCode, a.modelName, a.department, a.rationale]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [alerts, search, sevFilter, statusFilter, modelFilter]);

  const handleExport = () => {
    downloadCsvFile(
      'ai-predictive-alerts.csv',
      ['Model', 'Patient', 'Patient ID', 'Department', 'Risk Score %', 'Severity', 'Status', 'Rationale', 'Detected At'],
      filteredAlerts.map((a) => [
        a.modelName,
        a.patientName,
        a.patientCode,
        a.department,
        a.riskScore,
        a.severity,
        a.status,
        a.rationale,
        fmtDateTime(a.detectedAt),
      ]),
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">AI &amp; Predictive Analytics</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Clinical risk model monitoring, accuracy &amp; calibration tracking, drift governance, and decision-support alert review.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => refetch()} className="whitespace-nowrap shrink-0">
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
          <Button variant="secondary" onClick={handleExport} className="whitespace-nowrap shrink-0">
            <Download className="h-4 w-4" /> Export CSV
          </Button>
        </div>
      </div>

      {/* Clinical Decision-Support Disclaimer Banner */}
      <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 px-4 py-3 flex items-start gap-3">
        <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
        <p className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
          <span className="font-semibold">Clinical Decision-Support Notice:</span> Predictive risk scores are advisory aids intended to support—not replace—independent clinical judgment, bedside assessment, and physician orders. All high-risk alerts require verification by a licensed clinician before action.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Active Models</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">{summary.activeModels ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{summary.driftWatchCount ?? 0} on drift watch</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Avg Accuracy</p>
          <p className="text-2xl font-bold tabular-nums text-emerald-600 mt-1">{summary.avgAccuracyPct ?? 0}%</p>
          <p className="text-xs text-slate-500 mt-0.5">Validated holdout</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Mean ROC-AUC</p>
          <p className="text-2xl font-bold tabular-nums text-indigo-600 mt-1">{Number(summary.avgAuc ?? 0).toFixed(2)}</p>
          <p className="text-xs text-slate-500 mt-0.5">Discrimination score</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Predictions (24h)</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {(summary.predictions24h ?? 0).toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Real-time + batch</p>
        </Card>
        <Card className="p-4 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500">Open Alerts</p>
          <p className={`text-2xl font-bold tabular-nums mt-1 ${(summary.highRiskAlerts ?? 0) > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
            {summary.openAlerts ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{summary.highRiskAlerts ?? 0} high severity</p>
        </Card>
      </div>

      {isError ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-rose-600 mb-3">Unable to load predictive analytics platform.</p>
          <Button variant="secondary" onClick={() => refetch()}>Retry</Button>
        </Card>
      ) : isLoading ? (
        <Card className="p-10 text-center text-sm text-slate-500">Loading model performance &amp; alert feed...</Card>
      ) : (
        <>
          {/* Model Performance Chart + Cards */}
          <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
            <Card className="p-5 xl:col-span-2 flex flex-col">
              <div className="mb-3">
                <h2 className="font-semibold text-slate-900 dark:text-slate-100">Accuracy vs. ROC-AUC (%)</h2>
                <p className="text-xs text-slate-500">Comparison across deployed clinical &amp; ops models.</p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis domain={[60, 100]} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: 'none',
                        borderRadius: '8px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="accuracy" name="Accuracy %" fill="#0d9488" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="aucPct" name="AUC ×100" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <div className="xl:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {models.map((m) => (
                <Card key={m.id} className="p-4 flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Brain className="h-4 w-4 text-indigo-600 shrink-0" />
                        <h3 className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">{m.name}</h3>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">{m.category} · {m.version}</p>
                    </div>
                    <Badge tone={DRIFT_TONE[m.driftStatus] ?? 'emerald'}>{m.driftStatus}</Badge>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div>
                      <p className="text-slate-500">Accuracy</p>
                      <p className="font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">{m.accuracyPct}%</p>
                    </div>
                    <div>
                      <p className="text-slate-500">ROC-AUC</p>
                      <p className="font-bold tabular-nums text-indigo-600 mt-0.5">{m.auc.toFixed(2)}</p>
                    </div>
                    <div>
                      <p className="text-slate-500">Confidence</p>
                      <p className="font-bold tabular-nums text-emerald-600 mt-0.5">{m.confidencePct}%</p>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-600"
                        style={{ width: `${Math.min(100, m.confidencePct)}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                      <span>{m.predictions24h} runs / 24h</span>
                      <span>Calibrated {fmtDateOnly(m.lastCalibrated)}</span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 rounded-lg px-2.5 py-1.5">
                    {m.liveSignal}
                  </p>
                </Card>
              ))}
            </div>
          </div>

          {/* Recent Alert Feed */}
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold text-slate-900 dark:text-slate-100">Recent Prediction Alerts</h2>
                <p className="text-xs text-slate-500">Review patient-level risk flags and record clinician disposition.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-52">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search patient, unit, reason..."
                    className="pl-8 py-1.5 text-xs"
                  />
                </div>
                <Select value={modelFilter} onChange={(e) => setModelFilter(e.target.value)} className="w-44 py-1.5 text-xs">
                  <option value="ALL">All Models</option>
                  {sortByNameAsc(models, (m) => m.name).map((m) => <option key={m.id} value={m.name}>{m.name}</option>)}
                </Select>
                <Select value={sevFilter} onChange={(e) => setSevFilter(e.target.value)} className="w-32 py-1.5 text-xs">
                  <option value="ALL">All Severity</option>
                  <option value="High">High</option>
                  <option value="Low">Low</option>
                  <option value="Moderate">Moderate</option>
                </Select>
                <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-32 py-1.5 text-xs">
                  <option value="ALL">All Status</option>
                  <option value="Dismissed">Dismissed</option>
                  <option value="Open">Open</option>
                  <option value="Reviewed">Reviewed</option>
                </Select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm table-auto">
                <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 uppercase">
                  <tr>
                    <th className="px-3 py-2.5 text-left font-medium">Patient</th>
                    <th className="px-3 py-2.5 text-left font-medium">Model &amp; Unit</th>
                    <th className="px-3 py-2.5 text-left font-medium">Risk Signal</th>
                    <th className="px-3 py-2.5 text-left font-medium">Score</th>
                    <th className="px-3 py-2.5 text-left font-medium">Status</th>
                    <th className="px-3 py-2.5 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredAlerts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">No alerts match your filters.</td>
                    </tr>
                  ) : filteredAlerts.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 align-top">
                      <td className="px-3 py-3 whitespace-nowrap">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{a.patientName}</p>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-xs">
                        <p className="font-medium text-slate-800 dark:text-slate-200">{a.modelName}</p>
                        <p className="text-slate-500">{a.department}</p>
                        <p className="text-[11px] text-slate-400 tabular-nums">{fmtDateTime(a.detectedAt)}</p>
                      </td>
                      <td className="px-3 py-3 max-w-xs text-xs">
                        <p className="text-slate-800 dark:text-slate-200">{a.rationale}</p>
                        <p className="text-slate-500 mt-0.5">{a.recommendation}</p>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold tabular-nums text-slate-900 dark:text-slate-100">{a.riskScore}%</span>
                          <Badge tone={SEV_TONE[a.severity] ?? 'blue'}>{a.severity}</Badge>
                        </div>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <Badge tone={ALERT_STATUS_TONE[a.status] ?? 'neutral'}>{a.status}</Badge>
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {a.status !== 'Reviewed' && (
                            <Button
                              variant="secondary"
                              disabled={alertMut.isPending}
                              onClick={() => alertMut.mutate({ id: a.id, status: 'Reviewed' })}
                              className="text-xs px-2.5 py-1 whitespace-nowrap shrink-0"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> Mark Reviewed
                            </Button>
                          )}
                          {a.status === 'Open' && (
                            <Button
                              variant="secondary"
                              disabled={alertMut.isPending}
                              onClick={() => alertMut.mutate({ id: a.id, status: 'Dismissed' })}
                              className="text-xs px-2.5 py-1 whitespace-nowrap shrink-0"
                            >
                              <AlertTriangle className="h-3.5 w-3.5" /> Dismiss
                            </Button>
                          )}
                          {a.status !== 'Open' && (
                            <Button
                              variant="secondary"
                              disabled={alertMut.isPending}
                              onClick={() => alertMut.mutate({ id: a.id, status: 'Open' })}
                              className="text-xs px-2.5 py-1 whitespace-nowrap shrink-0"
                            >
                              Reopen
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
