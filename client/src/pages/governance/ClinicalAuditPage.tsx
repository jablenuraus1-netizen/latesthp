import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ClipboardCheck,
  Download,
  Plus,
  Search,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { downloadCsvFile, fmtDateOnly, fmtEnum } from '../../lib/utils';

const TOPICS = [
  'Antibiotic Stewardship',
  'Fall Risk Assessment',
  'Hand Hygiene',
  'Medication Reconciliation',
  'Sepsis Bundle Compliance',
  'Surgical Safety Checklist',
] as const;

const DEPARTMENTS = [
  'Cardiology',
  'Emergency',
  'ICU',
  'Internal Medicine',
  'Pediatrics',
  'Pharmacy',
  'Surgery',
] as const;

const SEVERITY_TONE: Record<string, 'rose' | 'orange' | 'amber' | 'neutral'> = {
  CRITICAL: 'rose',
  MAJOR: 'orange',
  MINOR: 'amber',
  OBSERVATION: 'neutral',
};

const AUDIT_STATUS_TONE: Record<string, 'emerald' | 'amber' | 'rose'> = {
  COMPLIANT: 'emerald',
  UNDER_REVIEW: 'amber',
  ACTION_REQUIRED: 'rose',
};

const ACTION_STATUS_TONE: Record<string, 'blue' | 'amber' | 'teal' | 'emerald'> = {
  OPEN: 'blue',
  IN_PROGRESS: 'amber',
  VERIFIED: 'teal',
  CLOSED: 'emerald',
};

export function ClinicalAuditPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'audits' | 'actions'>('audits');
  const [search, setSearch] = useState('');
  const [topicFilter, setTopicFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [sevFilter, setSevFilter] = useState('ALL');

  const [newAuditOpen, setNewAuditOpen] = useState(false);
  const [newActionOpen, setNewActionOpen] = useState(false);
  const [selectedAudit, setSelectedAudit] = useState<any | null>(null);

  const [auditForm, setAuditForm] = useState({
    topic: 'Sepsis Bundle Compliance',
    title: '',
    department: 'Emergency',
    sampleSize: '40',
    compliance: '88',
    targetPct: '90',
    findingSeverity: 'MINOR',
    leadAuditor: '',
    reviewDate: '',
    findingsSummary: '',
  });

  const [actionForm, setActionForm] = useState({
    auditId: '',
    auditCode: 'AUD-001',
    topic: 'Sepsis Bundle Compliance',
    title: '',
    owner: '',
    department: 'Emergency',
    severity: 'MAJOR',
    dueDate: '',
    reviewDate: '',
    notes: '',
  });

  const { data, isLoading, isError, refetch } = useQuery<any>({
    queryKey: ['enterprise', 'clinical-audit'],
    queryFn: () => apiFetch('/enterprise/clinical-audit'),
  });

  const audits: any[] = data?.audits ?? [];
  const actionPlans: any[] = data?.actionPlans ?? [];
  const chartData: any[] = data?.chartData ?? [];
  const summary = data?.summary ?? {};

  const invalidate = () => qc.invalidateQueries({ queryKey: ['enterprise', 'clinical-audit'] });

  const createAuditMut = useMutation({
    mutationFn: () => apiFetch('/enterprise/clinical-audit', {
      method: 'POST',
      body: JSON.stringify({
        ...auditForm,
        title: auditForm.title.trim() || `${auditForm.topic} — ${auditForm.department}`,
        sampleSize: Number(auditForm.sampleSize),
        compliance: Number(auditForm.compliance),
        targetPct: Number(auditForm.targetPct),
      }),
    }),
    onSuccess: () => {
      invalidate();
      setNewAuditOpen(false);
      setAuditForm({
        topic: 'Sepsis Bundle Compliance',
        title: '',
        department: 'Emergency',
        sampleSize: '40',
        compliance: '88',
        targetPct: '90',
        findingSeverity: 'MINOR',
        leadAuditor: '',
        reviewDate: '',
        findingsSummary: '',
      });
      toast.success('Clinical audit recorded.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to record audit'),
  });

  const createActionMut = useMutation({
    mutationFn: () => apiFetch('/enterprise/clinical-audit/actions', {
      method: 'POST',
      body: JSON.stringify(actionForm),
    }),
    onSuccess: () => {
      invalidate();
      setNewActionOpen(false);
      setActionForm({
        auditId: '',
        auditCode: 'AUD-001',
        topic: 'Sepsis Bundle Compliance',
        title: '',
        owner: '',
        department: 'Emergency',
        severity: 'MAJOR',
        dueDate: '',
        reviewDate: '',
        notes: '',
      });
      toast.success('Action plan created.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to create action plan'),
  });

  const updateActionMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/enterprise/clinical-audit/actions/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => { invalidate(); toast.success('Action plan status updated.'); },
    onError: (e: any) => toast.error(e?.message || 'Update failed'),
  });

  const filteredAudits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return audits.filter((a) => {
      if (topicFilter !== 'ALL' && a.topic !== topicFilter) return false;
      if (deptFilter !== 'ALL' && a.department !== deptFilter) return false;
      if (sevFilter !== 'ALL' && a.findingSeverity !== sevFilter) return false;
      if (!q) return true;
      return [a.auditCode, a.title, a.topic, a.department, a.leadAuditor, a.findingsSummary]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [audits, search, topicFilter, deptFilter, sevFilter]);

  const filteredActions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return actionPlans.filter((a) => {
      if (topicFilter !== 'ALL' && a.topic !== topicFilter) return false;
      if (deptFilter !== 'ALL' && a.department !== deptFilter) return false;
      if (sevFilter !== 'ALL' && a.severity !== sevFilter) return false;
      if (!q) return true;
      return [a.auditCode, a.title, a.topic, a.owner, a.department, a.notes]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [actionPlans, search, topicFilter, deptFilter, sevFilter]);

  const openActionForAudit = (audit: any) => {
    setActionForm({
      auditId: audit.id,
      auditCode: audit.auditCode,
      topic: audit.topic,
      title: '',
      owner: audit.leadAuditor || '',
      department: audit.department,
      severity: audit.findingSeverity === 'OBSERVATION' ? 'MINOR' : audit.findingSeverity,
      dueDate: audit.reviewDate || '',
      reviewDate: audit.reviewDate || '',
      notes: '',
    });
    setNewActionOpen(true);
  };

  const handleExport = () => {
    if (tab === 'actions') {
      downloadCsvFile(
        'clinical-audit-actions.csv',
        ['Audit Ref', 'Topic', 'Action Title', 'Department', 'Owner', 'Severity', 'Due Date', 'Review Date', 'Status'],
        filteredActions.map((a) => [a.auditCode, a.topic, a.title, a.department, a.owner, fmtEnum(a.severity), a.dueDate, a.reviewDate, fmtEnum(a.status)]),
      );
      return;
    }
    downloadCsvFile(
      'clinical-audits.csv',
      ['Audit Code', 'Topic', 'Department', 'Sample Size', 'Compliance %', 'Target %', 'Severity', 'Status', 'Lead Auditor', 'Review Date'],
      filteredAudits.map((a) => [a.auditCode, a.topic, a.department, a.sampleSize, a.compliance, a.targetPct, fmtEnum(a.findingSeverity), fmtEnum(a.status), a.leadAuditor, a.reviewDate]),
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Clinical Audit &amp; Research</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Evidence-based clinical compliance reviews, sample size vs. target tracking, severity findings, and linked corrective action plans.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={handleExport} className="whitespace-nowrap shrink-0">
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Button variant="secondary" onClick={() => setNewActionOpen(true)} className="whitespace-nowrap shrink-0">
            <Plus className="h-4 w-4" /> Link Action Plan
          </Button>
          <Button onClick={() => setNewAuditOpen(true)} className="whitespace-nowrap shrink-0">
            <Plus className="h-4 w-4" /> Record Audit
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Avg Compliance</p>
          <p className={`text-2xl font-bold tabular-nums mt-1 ${(summary.avgCompliance ?? 0) >= (summary.avgTarget ?? 90) ? 'text-emerald-600' : 'text-amber-600'}`}>
            {summary.avgCompliance ?? 0}%
          </p>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">Target benchmark {summary.avgTarget ?? 90}%</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Audits Completed</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">{summary.totalAudits ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{summary.compliantCount ?? 0} meeting target</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Cases Sampled</p>
          <p className="text-2xl font-bold tabular-nums text-indigo-600 mt-1">{summary.totalCasesSampled ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">Charts &amp; bedside observations</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Critical / Major Findings</p>
          <p className={`text-2xl font-bold tabular-nums mt-1 ${(summary.criticalFindings ?? 0) > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
            {summary.criticalFindings ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{summary.actionRequiredCount ?? 0} action required</p>
        </Card>
        <Card className="p-4 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500">Open Action Plans</p>
          <p className="text-2xl font-bold tabular-nums text-amber-600 mt-1">{summary.openActionPlans ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">Of {actionPlans.length} linked plans</p>
        </Card>
      </div>

      {/* Chart: Sample Size vs Target % Compliance */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Sample Size vs. Compliance Against Target</h2>
            <p className="text-xs text-slate-500">Observed chart/case sample volume (bars) paired with actual compliance % and institutional target %.</p>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">{chartData.length} active audit {chartData.length === 1 ? 'cycle' : 'cycles'}</span>
        </div>
        {chartData.length === 0 ? (
          <div className="h-56 flex items-center justify-center text-sm text-slate-500">Record a clinical audit to populate compliance analytics.</div>
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 8, right: 16, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} interval={0} />
                <YAxis yAxisId="left" tick={{ fontSize: 11, fill: '#64748b' }} label={{ value: 'Cases', angle: -90, position: 'insideLeft', style: { fontSize: 10, fill: '#64748b' } }} />
                <YAxis yAxisId="right" orientation="right" domain={[50, 100]} tick={{ fontSize: 11, fill: '#64748b' }} unit="%" />
                <Tooltip
                  contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }}
                  formatter={(value: any, name: string) => [name === 'Sample Size' ? `${value} cases` : `${value}%`, name]}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar yAxisId="left" dataKey="sampleSize" name="Sample Size" fill="#6366f1" fillOpacity={0.28} radius={[4, 4, 0, 0]} maxBarSize={42} />
                <Line yAxisId="right" type="monotone" dataKey="compliance" name="Actual %" stroke="#0d9488" strokeWidth={2.5} dot={{ r: 4 }} />
                <Line yAxisId="right" type="monotone" dataKey="target" name="Target %" stroke="#f59e0b" strokeWidth={2} strokeDasharray="5 4" dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      {/* Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setTab('audits')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'audits' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Audit Cycles ({audits.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('actions')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'actions' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Action Plans ({actionPlans.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-48">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search topic, auditor..."
              className="pl-8 py-1.5 text-xs"
            />
          </div>
          <Select value={topicFilter} onChange={(e) => setTopicFilter(e.target.value)} className="w-44 py-1.5 text-xs">
            <option value="ALL">All Topics</option>
            {TOPICS.map((t) => <option key={t} value={t}>{t}</option>)}
          </Select>
          <Select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="w-36 py-1.5 text-xs">
            <option value="ALL">All Departments</option>
            {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
          </Select>
          <Select value={sevFilter} onChange={(e) => setSevFilter(e.target.value)} className="w-32 py-1.5 text-xs">
            <option value="ALL">All Severities</option>
            <option value="CRITICAL">Critical</option>
            <option value="MAJOR">Major</option>
            <option value="MINOR">Minor</option>
            <option value="OBSERVATION">Observation</option>
          </Select>
        </div>
      </div>

      {/* Main Content */}
      {isError ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-rose-600 mb-3">Unable to load clinical audit records.</p>
          <Button variant="secondary" onClick={() => refetch()}>Retry</Button>
        </Card>
      ) : isLoading ? (
        <Card className="p-10 text-center text-sm text-slate-500">Loading clinical audit dashboard...</Card>
      ) : tab === 'audits' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm table-auto">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Audit &amp; Topic</th>
                  <th className="px-3 py-3 text-left font-medium">Department</th>
                  <th className="px-3 py-3 text-right font-medium">Sample</th>
                  <th className="px-3 py-3 text-left font-medium">Compliance vs Target</th>
                  <th className="px-3 py-3 text-left font-medium">Finding</th>
                  <th className="px-3 py-3 text-left font-medium">Status</th>
                  <th className="px-3 py-3 text-left font-medium">Review Date</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredAudits.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                      No clinical audits match your filters.
                    </td>
                  </tr>
                ) : filteredAudits.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <div className="flex items-start gap-2">
                        <ClipboardCheck className="h-4 w-4 text-slate-400 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 dark:text-slate-100">{a.topic}</p>
                          <p className="text-xs text-slate-500 tabular-nums">
                            Lead: {a.leadAuditor}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-slate-700 dark:text-slate-300">{a.department}</td>
                    <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">
                      <span className="font-medium text-slate-900 dark:text-slate-100">{a.compliantCases}/{a.sampleSize}</span>
                    </td>
                    <td className="px-3 py-3 min-w-[140px]">
                      <div className="flex items-center justify-between text-xs tabular-nums mb-1">
                        <span className={`font-semibold ${a.compliance >= a.targetPct ? 'text-emerald-600' : a.variancePct >= -5 ? 'text-amber-600' : 'text-rose-600'}`}>
                          {a.compliance}%
                        </span>
                        <span className="text-slate-400">Target {a.targetPct}%</span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={a.compliance >= a.targetPct ? 'bg-emerald-500 h-full' : a.variancePct >= -5 ? 'bg-amber-500 h-full' : 'bg-rose-500 h-full'}
                          style={{ width: `${Math.min(100, Math.max(0, a.compliance))}%` }}
                        />
                      </div>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <Badge tone={SEVERITY_TONE[a.findingSeverity] ?? 'neutral'}>{fmtEnum(a.findingSeverity)}</Badge>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <Badge tone={AUDIT_STATUS_TONE[a.status] ?? 'amber'}>{fmtEnum(a.status)}</Badge>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                      {fmtDateOnly(a.reviewDate)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          variant="secondary"
                          onClick={() => setSelectedAudit(a)}
                          className="text-xs px-2.5 py-1 whitespace-nowrap shrink-0"
                        >
                          Details
                        </Button>
                        <Button
                          onClick={() => openActionForAudit(a)}
                          className="text-xs px-2.5 py-1 whitespace-nowrap shrink-0"
                        >
                          + Action
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm table-auto">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Action Plan</th>
                  <th className="px-3 py-3 text-left font-medium">Linked Audit</th>
                  <th className="px-3 py-3 text-left font-medium">Owner</th>
                  <th className="px-3 py-3 text-left font-medium">Severity</th>
                  <th className="px-3 py-3 text-left font-medium">Review Date</th>
                  <th className="px-3 py-3 text-left font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Update</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredActions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      No linked action plans match your filters.
                    </td>
                  </tr>
                ) : filteredActions.map((act) => (
                  <tr key={act.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{act.title}</p>
                      {act.notes && <p className="text-xs text-slate-500 mt-0.5">{act.notes}</p>}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-xs">
                      <p className="font-medium text-slate-800 dark:text-slate-200">{act.topic}</p>
                      <p className="text-slate-500">{act.department}</p>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-slate-700 dark:text-slate-300">{act.owner}</td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <Badge tone={SEVERITY_TONE[act.severity] ?? 'neutral'}>{fmtEnum(act.severity)}</Badge>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-xs tabular-nums">
                      <div className={act.overdue ? 'text-rose-600 font-semibold' : 'text-slate-700 dark:text-slate-300'}>
                        {fmtDateOnly(act.reviewDate)}
                      </div>
                      <div className="text-slate-400">Due {fmtDateOnly(act.dueDate)}</div>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <Badge tone={ACTION_STATUS_TONE[act.status] ?? 'blue'}>{fmtEnum(act.status)}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <Select
                        value={act.status}
                        onChange={(e) => updateActionMut.mutate({ id: act.id, status: e.target.value })}
                        className="w-32 py-1 text-xs ml-auto"
                        aria-label={`Status for ${act.title}`}
                      >
                        <option value="CLOSED">Closed</option>
                        <option value="IN_PROGRESS">In Progress</option>
                        <option value="OPEN">Open</option>
                        <option value="VERIFIED">Verified</option>
                      </Select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Audit Detail Modal */}
      {selectedAudit && (
        <QuickModal title={`${selectedAudit.auditCode} — ${selectedAudit.topic}`} onClose={() => setSelectedAudit(null)} size="md">
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <p className="text-slate-500">Department</p>
                <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">{selectedAudit.department}</p>
              </div>
              <div>
                <p className="text-slate-500">Lead Auditor</p>
                <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">{selectedAudit.leadAuditor}</p>
              </div>
              <div>
                <p className="text-slate-500">Sample Size</p>
                <p className="font-medium tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {selectedAudit.compliantCases} / {selectedAudit.sampleSize} compliant
                </p>
              </div>
              <div>
                <p className="text-slate-500">Compliance vs Target</p>
                <p className="font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {selectedAudit.compliance}% (Target {selectedAudit.targetPct}%)
                </p>
              </div>
              <div>
                <p className="text-slate-500">Audited On</p>
                <p className="font-medium tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">{fmtDateOnly(selectedAudit.auditedAt)}</p>
              </div>
              <div>
                <p className="text-slate-500">Next Review Date</p>
                <p className="font-medium tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">{fmtDateOnly(selectedAudit.reviewDate)}</p>
              </div>
            </div>
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
              <p className="text-xs font-medium text-slate-500 mb-1">Audit Findings Summary</p>
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{selectedAudit.findingsSummary}</p>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setSelectedAudit(null)}>Close</Button>
              <Button onClick={() => { const a = selectedAudit; setSelectedAudit(null); openActionForAudit(a); }}>
                Link Action Plan
              </Button>
            </div>
          </div>
        </QuickModal>
      )}

      {/* Record Audit Modal */}
      {newAuditOpen && (
        <QuickModal title="Record Clinical Audit" onClose={() => setNewAuditOpen(false)} size="md">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); createAuditMut.mutate(); }}>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Audit Topic</label>
                <Select value={auditForm.topic} onChange={(e) => setAuditForm((f) => ({ ...f, topic: e.target.value }))}>
                  {TOPICS.map((t) => <option key={t} value={t}>{t}</option>)}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Department</label>
                <Select value={auditForm.department} onChange={(e) => setAuditForm((f) => ({ ...f, department: e.target.value }))}>
                  {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </Select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Audit Title</label>
              <Input
                value={auditForm.title}
                onChange={(e) => setAuditForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="e.g., Sepsis 1-Hour Bundle Compliance Audit"
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Sample Size</label>
                <Input type="number" min="1" required value={auditForm.sampleSize} onChange={(e) => setAuditForm((f) => ({ ...f, sampleSize: e.target.value }))} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Compliance %</label>
                <Input type="number" step="0.1" min="0" max="100" required value={auditForm.compliance} onChange={(e) => setAuditForm((f) => ({ ...f, compliance: e.target.value }))} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Target %</label>
                <Input type="number" step="0.1" min="1" max="100" required value={auditForm.targetPct} onChange={(e) => setAuditForm((f) => ({ ...f, targetPct: e.target.value }))} />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Severity</label>
                <Select value={auditForm.findingSeverity} onChange={(e) => setAuditForm((f) => ({ ...f, findingSeverity: e.target.value }))}>
                  <option value="CRITICAL">Critical</option>
                  <option value="MAJOR">Major</option>
                  <option value="MINOR">Minor</option>
                  <option value="OBSERVATION">Observation</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Lead Auditor</label>
                <Input value={auditForm.leadAuditor} onChange={(e) => setAuditForm((f) => ({ ...f, leadAuditor: e.target.value }))} placeholder="Dr. Rahman" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Review Date</label>
                <Input type="date" value={auditForm.reviewDate} onChange={(e) => setAuditForm((f) => ({ ...f, reviewDate: e.target.value }))} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Findings Summary</label>
              <Input value={auditForm.findingsSummary} onChange={(e) => setAuditForm((f) => ({ ...f, findingsSummary: e.target.value }))} placeholder="Key gaps observed and shift/unit notes..." />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setNewAuditOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createAuditMut.isPending}>{createAuditMut.isPending ? 'Saving...' : 'Save Audit'}</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {/* Link Action Plan Modal */}
      {newActionOpen && (
        <QuickModal title="Link Clinical Audit Action Plan" onClose={() => setNewActionOpen(false)} size="md">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); createActionMut.mutate(); }}>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Audit Topic</label>
                <Select value={actionForm.topic} onChange={(e) => setActionForm((f) => ({ ...f, topic: e.target.value }))}>
                  {TOPICS.map((t) => <option key={t} value={t}>{t}</option>)}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Department</label>
                <Select value={actionForm.department} onChange={(e) => setActionForm((f) => ({ ...f, department: e.target.value }))}>
                  {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </Select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Corrective Action</label>
              <Input required value={actionForm.title} onChange={(e) => setActionForm((f) => ({ ...f, title: e.target.value }))} placeholder="e.g., Implement hard-stop sign-out prompt in OT module" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Assigned Owner</label>
                <Input required value={actionForm.owner} onChange={(e) => setActionForm((f) => ({ ...f, owner: e.target.value }))} placeholder="Lead clinician or nurse manager" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Severity</label>
                <Select value={actionForm.severity} onChange={(e) => setActionForm((f) => ({ ...f, severity: e.target.value }))}>
                  <option value="CRITICAL">Critical</option>
                  <option value="MAJOR">Major</option>
                  <option value="MINOR">Minor</option>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Due Date</label>
                <Input type="date" value={actionForm.dueDate} onChange={(e) => setActionForm((f) => ({ ...f, dueDate: e.target.value }))} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Review Date</label>
                <Input type="date" value={actionForm.reviewDate} onChange={(e) => setActionForm((f) => ({ ...f, reviewDate: e.target.value }))} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Notes</label>
              <Input value={actionForm.notes} onChange={(e) => setActionForm((f) => ({ ...f, notes: e.target.value }))} placeholder="Implementation details or verification criteria..." />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setNewActionOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createActionMut.isPending}>{createActionMut.isPending ? 'Saving...' : 'Create Action Plan'}</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
