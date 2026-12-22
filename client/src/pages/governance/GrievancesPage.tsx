import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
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
  AlertTriangle,
  Clock,
  Download,
  MessageSquarePlus,
  Plus,
  Search,
  Star,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { downloadCsvFile, fmtDateOnly, fmtDateTime, fmtEnum, sortByNameAsc } from '../../lib/utils';
import { HOSPITAL_DEPARTMENT_NAMES } from '../../lib/options';

const CATEGORIES = ['Billing', 'Clinical', 'Hygiene', 'Staff Behavior', 'Wait Time'] as const;

const STATUS_TONE: Record<string, 'emerald' | 'amber' | 'rose' | 'blue'> = {
  RESOLVED: 'emerald',
  INVESTIGATING: 'amber',
  ESCALATED: 'rose',
  OPEN: 'blue',
};

const SEVERITY_TONE: Record<string, 'rose' | 'orange' | 'amber' | 'neutral'> = {
  CRITICAL: 'rose',
  HIGH: 'orange',
  MEDIUM: 'amber',
  LOW: 'neutral',
};

const CATEGORY_TONE: Record<string, 'indigo' | 'blue' | 'amber' | 'teal' | 'rose'> = {
  Clinical: 'rose',
  Billing: 'blue',
  'Wait Time': 'amber',
  Hygiene: 'teal',
  'Staff Behavior': 'indigo',
};

function formatSlaText(g: any): string {
  if (g.status === 'RESOLVED') return 'SLA Met';
  const hrs = Number(g.slaHoursRemaining ?? 0);
  if (hrs < 0) return `Breached ${Math.abs(Math.round(hrs))}h ago`;
  if (hrs < 1) return `<1h remaining`;
  return `${Math.round(hrs)}h remaining`;
}

export function GrievancesPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'queue' | 'feedback'>('queue');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [sevFilter, setSevFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [newOpen, setNewOpen] = useState(false);
  const [fbOpen, setFbOpen] = useState(false);
  const [selected, setSelected] = useState<any | null>(null);

  const [form, setForm] = useState({
    category: 'Clinical', severity: 'HIGH', source: 'DESK', reporterType: 'PATIENT',
    reporterName: '', patientCode: '', contactPhone: '', department: 'Emergency',
    assignedOwner: 'Patient Relations Officer', summary: '',
  });
  const [manageForm, setManageForm] = useState({
    status: 'OPEN', severity: 'MEDIUM', assignedOwner: '', department: '', resolution: '', escalatedReason: '',
  });
  const [fbForm, setFbForm] = useState({ rating: '5', npsScore: '9', department: 'Outpatient Clinic', channel: 'QR Survey', comment: '' });

  const { data, isLoading } = useQuery<any>({
    queryKey: ['enterprise', 'grievances'],
    queryFn: () => apiFetch('/enterprise/grievances'),
  });
  const { data: deptRows = [] } = useQuery<any[]>({
    queryKey: ['departments'],
    queryFn: () => apiFetch('/departments'),
  });

  const departmentOptions = useMemo(() => {
    const names = new Set<string>([
      'Billing Desk',
      'Emergency',
      'Outpatient Clinic',
      ...HOSPITAL_DEPARTMENT_NAMES,
      ...deptRows.map((d: any) => d.name).filter(Boolean),
    ]);
    return sortByNameAsc(Array.from(names));
  }, [deptRows]);

  const grievances: any[] = data?.grievances ?? [];
  const feedback: any[] = data?.feedback ?? [];
  const nps = data?.npsSummary ?? {
    npsScore: 0, promoters: 0, passives: 0, detractors: 0,
    promoterPct: 0, passivePct: 0, detractorPct: 0, avgRating: 0, totalResponses: 0,
    ratingDistribution: [], categoryBreakdown: [], npsTrend: [],
  };
  const summary = data?.summary ?? {};

  const invalidate = () => qc.invalidateQueries({ queryKey: ['enterprise', 'grievances'] });

  const createMut = useMutation({
    mutationFn: () => apiFetch('/enterprise/grievances', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => { invalidate(); setNewOpen(false); toast.success('Complaint logged and SLA clock started.'); },
    onError: (e: any) => toast.error(e?.message || 'Failed to log grievance'),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiFetch(`/enterprise/grievances/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    onSuccess: () => { invalidate(); setSelected(null); toast.success('Case updated.'); },
    onError: (e: any) => toast.error(e?.message || 'Failed to update case'),
  });

  const fbMut = useMutation({
    mutationFn: () => apiFetch('/enterprise/grievances/feedback', { method: 'POST', body: JSON.stringify(fbForm) }),
    onSuccess: () => { invalidate(); setFbOpen(false); toast.success('Feedback recorded.'); },
    onError: (e: any) => toast.error(e?.message || 'Failed to record feedback'),
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return grievances.filter((g) => {
      if (catFilter !== 'ALL' && g.category !== catFilter) return false;
      if (sevFilter !== 'ALL' && g.severity !== sevFilter) return false;
      if (statusFilter !== 'ALL' && g.status !== statusFilter) return false;
      if (!q) return true;
      return [g.caseCode, g.summary, g.category, g.reporterName, g.patientCode, g.assignedOwner, g.department]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [grievances, search, catFilter, sevFilter, statusFilter]);

  const openManage = (g: any) => {
    setManageForm({
      status: g.status,
      severity: g.severity,
      assignedOwner: g.assignedOwner ?? '',
      department: g.department ?? '',
      resolution: g.resolution ?? '',
      escalatedReason: g.escalatedReason ?? '',
    });
    setSelected(g);
  };

  const handleExport = () => {
    downloadCsvFile(
      'grievances-report.csv',
      ['Case', 'Category', 'Severity', 'Status', 'Reporter', 'Assigned Owner', 'Department', 'SLA Status', 'Summary', 'Resolution'],
      filtered.map((g) => [
        g.caseCode, g.category, fmtEnum(g.severity), fmtEnum(g.status), g.reporterName,
        g.assignedOwner, g.department, formatSlaText(g), g.summary, g.resolution ?? '',
      ]),
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Grievances &amp; Feedback</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Patient &amp; family complaint intake, SLA escalation tracking, resolution notes, and Net Promoter Score (NPS) analytics.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={handleExport} className="whitespace-nowrap shrink-0">
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Button variant="secondary" onClick={() => setFbOpen(true)} className="whitespace-nowrap shrink-0">
            <MessageSquarePlus className="h-4 w-4" /> Record NPS
          </Button>
          <Button onClick={() => setNewOpen(true)} className="whitespace-nowrap shrink-0">
            <Plus className="h-4 w-4" /> Log Complaint
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Cases</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {(summary.open ?? 0) + (summary.investigating ?? 0) + (summary.escalated ?? 0)}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">{summary.open ?? 0} open · {summary.investigating ?? 0} reviewing</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">SLA Breached</p>
          <p className={`text-2xl font-bold tabular-nums mt-1 ${(summary.slaBreached ?? 0) > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
            {summary.slaBreached ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Action required</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Escalated</p>
          <p className="text-2xl font-bold tabular-nums text-orange-600 mt-1">{summary.escalated ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">Leadership review</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Resolved</p>
          <p className="text-2xl font-bold tabular-nums text-emerald-600 mt-1">{summary.resolved ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">Of {summary.totalGrievances ?? 0} logged</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Net Promoter Score</p>
          <p className={`text-2xl font-bold tabular-nums mt-1 ${nps.npsScore >= 30 ? 'text-emerald-600' : nps.npsScore >= 0 ? 'text-amber-600' : 'text-rose-600'}`}>
            {nps.npsScore > 0 ? `+${nps.npsScore}` : nps.npsScore}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">{nps.totalResponses} {nps.totalResponses === 1 ? 'response' : 'responses'}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Avg Satisfaction</p>
          <p className="text-2xl font-bold tabular-nums text-blue-600 mt-1">{nps.avgRating} / 5</p>
          <p className="text-xs text-slate-500 mt-0.5">{nps.promoterPct}% promoters</p>
        </Card>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Card className="p-5">
          <div className="flex items-start justify-between gap-2 mb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">NPS &amp; Patient Satisfaction Trend</h2>
              <p className="text-xs text-slate-500">6-month rolling score with promoter breakdown</p>
            </div>
            <div className="text-right text-xs text-slate-500 tabular-nums shrink-0">
              <span className="text-emerald-600 font-medium">{nps.promoterPct}% Promoters</span> · {nps.passivePct}% Passives · <span className="text-rose-600 font-medium">{nps.detractorPct}% Detractors</span>
            </div>
          </div>
          <div className="h-2 w-full rounded-full overflow-hidden flex mb-4 bg-slate-100 dark:bg-slate-800">
            <div className="bg-emerald-500" style={{ width: `${nps.promoterPct}%` }} title={`Promoters ${nps.promoterPct}%`} />
            <div className="bg-amber-400" style={{ width: `${nps.passivePct}%` }} title={`Passives ${nps.passivePct}%`} />
            <div className="bg-rose-500" style={{ width: `${nps.detractorPct}%` }} title={`Detractors ${nps.detractorPct}%`} />
          </div>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height={220}>
              <ComposedChart data={nps.npsTrend} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="left" domain={[-20, 100]} tick={{ fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" domain={[1, 5]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar yAxisId="left" dataKey="nps" name="NPS Score" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Line yAxisId="right" type="monotone" dataKey="satisfaction" name="Avg Rating (1–5)" stroke="#2563eb" strokeWidth={2} dot={{ r: 3 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5">
          <div className="mb-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Complaints by Category</h2>
            <p className="text-xs text-slate-500">Active vs resolved case volume across service lines</p>
          </div>
          <div className="h-[248px]">
            <ResponsiveContainer width="100%" height={248}>
              <BarChart data={nps.categoryBreakdown} margin={{ top: 8, right: 12, left: -16, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="open" name="Active / Escalated" stackId="a" fill="#f59e0b" />
                <Bar dataKey="resolved" name="Resolved" stackId="a" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setTab('queue')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'queue' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Grievance Queue ({grievances.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('feedback')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'feedback' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Patient Feedback ({feedback.length})
          </button>
        </div>

        {tab === 'queue' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-52">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search case, owner..." className="pl-8 py-1.5 text-xs" />
            </div>
            <Select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="w-36 py-1.5 text-xs">
              <option value="ALL">All Categories</option>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
            <Select value={sevFilter} onChange={(e) => setSevFilter(e.target.value)} className="w-32 py-1.5 text-xs">
              <option value="ALL">All Severities</option>
              <option value="CRITICAL">Critical</option>
              <option value="HIGH">High</option>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
            </Select>
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-36 py-1.5 text-xs">
              <option value="ALL">All Statuses</option>
              <option value="ESCALATED">Escalated</option>
              <option value="INVESTIGATING">Investigating</option>
              <option value="OPEN">Open</option>
              <option value="RESOLVED">Resolved</option>
            </Select>
          </div>
        )}
      </div>

      {isLoading ? (
        <Card className="p-10 text-center text-sm text-slate-500">Loading grievance &amp; feedback data...</Card>
      ) : tab === 'queue' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-[10px] text-slate-500 uppercase">
                <tr>
                  <th className="text-left px-2.5 py-2.5 font-medium">Case &amp; Reporter</th>
                  <th className="text-left px-2.5 py-2.5 font-medium">Category &amp; Severity</th>
                  <th className="text-left px-2.5 py-2.5 font-medium">Summary &amp; Resolution</th>
                  <th className="text-left px-2.5 py-2.5 font-medium">Assigned Owner</th>
                  <th className="text-left px-2.5 py-2.5 font-medium">SLA Countdown</th>
                  <th className="text-left px-2.5 py-2.5 font-medium">Status</th>
                  <th className="text-right px-2.5 py-2.5 font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((g) => (
                  <tr key={g.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-2.5 py-2.5 align-top whitespace-nowrap">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{g.reporterName}</p>
                      <p className="text-[11px] text-slate-500">{fmtEnum(g.reporterType)} · Via {fmtEnum(g.source)}</p>
                    </td>
                    <td className="px-2.5 py-2.5 align-top whitespace-nowrap space-y-1">
                      <div><Badge tone={CATEGORY_TONE[g.category] ?? 'blue'}>{g.category}</Badge></div>
                      <div><Badge tone={SEVERITY_TONE[g.severity] ?? 'neutral'}>{fmtEnum(g.severity)}</Badge></div>
                    </td>
                    <td className="px-2.5 py-2.5 align-top min-w-[175px]">
                      <p className="text-slate-900 dark:text-slate-100">{g.summary}</p>
                      {g.resolution && (
                        <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-1">Resolution: {g.resolution}</p>
                      )}
                      {g.escalatedReason && g.status === 'ESCALATED' && (
                        <p className="text-[11px] text-rose-600 mt-1">Escalation: {g.escalatedReason}</p>
                      )}
                    </td>
                    <td className="px-2.5 py-2.5 align-top whitespace-nowrap text-[11px]">
                      <p className="font-medium text-slate-800 dark:text-slate-200">{g.assignedOwner}</p>
                      <p className="text-slate-500">{g.department}</p>
                    </td>
                    <td className="px-2.5 py-2.5 align-top whitespace-nowrap text-[11px] tabular-nums">
                      <span className={`inline-flex items-center gap-1 font-medium ${g.slaBreached ? 'text-rose-600' : g.status === 'RESOLVED' ? 'text-emerald-600' : 'text-slate-700 dark:text-slate-300'}`}>
                        {g.slaBreached ? <AlertTriangle className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                        {formatSlaText(g)}
                      </span>
                      <p className="text-[10px] text-slate-500 mt-0.5">{g.slaTargetHours}h target SLA</p>
                    </td>
                    <td className="px-2.5 py-2.5 align-top whitespace-nowrap">
                      <Badge tone={STATUS_TONE[g.status] ?? 'blue'}>{fmtEnum(g.status)}</Badge>
                    </td>
                    <td className="px-2.5 py-2.5 align-top whitespace-nowrap text-right">
                      <Button variant="secondary" onClick={() => openManage(g)} className="text-[11px] py-1 px-2 whitespace-nowrap shrink-0">
                        Manage
                      </Button>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">No complaints match your filters.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {feedback.map((f) => (
            <Card key={f.id} className="p-4 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-medium text-sm text-slate-900 dark:text-slate-100">{f.patientName}</p>
                    <p className="text-xs text-slate-500">{f.department} · {f.channel}</p>
                  </div>
                  <Badge tone={f.npsSegment === 'PROMOTER' ? 'emerald' : f.npsSegment === 'PASSIVE' ? 'amber' : 'rose'}>
                    NPS {f.npsScore} · {fmtEnum(f.npsSegment)}
                  </Badge>
                </div>
                <div className="flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star key={n} className={`h-3.5 w-3.5 ${n <= f.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-slate-700'}`} />
                  ))}
                  <span className="ml-1.5 text-xs text-slate-500 tabular-nums">{f.rating}.0</span>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{f.comment || 'No additional comment left.'}</p>
              </div>
              <p className="text-[11px] text-slate-400 tabular-nums pt-2 border-t border-slate-100 dark:border-slate-800">
                Submitted {fmtDateOnly(f.createdAt)}
              </p>
            </Card>
          ))}
        </div>
      )}

      {/* New Complaint Modal */}
      {newOpen && (
        <QuickModal title="Log Patient / Family Complaint" size="lg" onClose={() => setNewOpen(false)}>
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Category</label>
                <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="mt-1">
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Severity (sets SLA)</label>
                <Select value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })} className="mt-1">
                  <option value="CRITICAL">Critical (4h SLA)</option>
                  <option value="HIGH">High (12h SLA)</option>
                  <option value="LOW">Low (48h SLA)</option>
                  <option value="MEDIUM">Medium (24h SLA)</option>
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Intake Channel</label>
                <Select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} className="mt-1">
                  <option value="DESK">Help Desk</option>
                  <option value="WEB">Patient Portal</option>
                  <option value="QR">QR Survey</option>
                  <option value="SMS">SMS Helpline</option>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Reporter Name</label>
                <Input value={form.reporterName} onChange={(e) => setForm({ ...form, reporterName: e.target.value })} placeholder="Full name" className="mt-1" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Reporter Role</label>
                <Select value={form.reporterType} onChange={(e) => setForm({ ...form, reporterType: e.target.value })} className="mt-1">
                  <option value="FAMILY">Family Member</option>
                  <option value="PATIENT">Patient</option>
                  <option value="VISITOR">Visitor</option>
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Contact Phone</label>
                <Input value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} placeholder="+880..." className="mt-1" />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Department</label>
                <Select value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className="mt-1">
                  {departmentOptions.map((d) => <option key={d} value={d}>{d}</option>)}
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Assigned Owner</label>
                <Input value={form.assignedOwner} onChange={(e) => setForm({ ...form, assignedOwner: e.target.value })} className="mt-1" />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Complaint Summary</label>
              <Input value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} placeholder="Describe the issue clearly for investigation..." className="mt-1" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setNewOpen(false)}>Cancel</Button>
              <Button onClick={() => createMut.mutate()} disabled={createMut.isPending || !form.summary.trim()}>
                Log Complaint
              </Button>
            </div>
          </div>
        </QuickModal>
      )}

      {/* Manage Case Modal */}
      {selected && (
        <QuickModal title={`Manage Grievance · ${selected.caseCode}`} size="lg" onClose={() => setSelected(null)}>
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={CATEGORY_TONE[selected.category] ?? 'blue'}>{selected.category}</Badge>
                <Badge tone={SEVERITY_TONE[selected.severity] ?? 'neutral'}>{fmtEnum(selected.severity)}</Badge>
                <span className="text-slate-500">Logged {fmtDateTime(selected.createdAt)} · SLA: {formatSlaText(selected)}</span>
              </div>
              <p className="text-sm text-slate-900 dark:text-slate-100 pt-1">{selected.summary}</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Case Status</label>
                <Select value={manageForm.status} onChange={(e) => setManageForm({ ...manageForm, status: e.target.value })} className="mt-1">
                  <option value="ESCALATED">Escalated</option>
                  <option value="INVESTIGATING">Investigating</option>
                  <option value="OPEN">Open</option>
                  <option value="RESOLVED">Resolved</option>
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Severity</label>
                <Select value={manageForm.severity} onChange={(e) => setManageForm({ ...manageForm, severity: e.target.value })} className="mt-1">
                  <option value="CRITICAL">Critical</option>
                  <option value="HIGH">High</option>
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Assigned Owner</label>
                <Input value={manageForm.assignedOwner} onChange={(e) => setManageForm({ ...manageForm, assignedOwner: e.target.value })} className="mt-1" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Department</label>
                <Select value={manageForm.department} onChange={(e) => setManageForm({ ...manageForm, department: e.target.value })} className="mt-1">
                  {departmentOptions.map((d) => <option key={d} value={d}>{d}</option>)}
                </Select>
              </div>
            </div>
            {manageForm.status === 'ESCALATED' && (
              <div>
                <label className="text-xs font-medium text-rose-600">Escalation Reason</label>
                <Input value={manageForm.escalatedReason} onChange={(e) => setManageForm({ ...manageForm, escalatedReason: e.target.value })} placeholder="Why was this escalated?" className="mt-1" />
              </div>
            )}
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Resolution Notes</label>
              <Input value={manageForm.resolution} onChange={(e) => setManageForm({ ...manageForm, resolution: e.target.value })} placeholder="Investigation findings, corrective action, patient confirmation..." className="mt-1" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setSelected(null)}>Cancel</Button>
              <Button onClick={() => updateMut.mutate({ id: selected.id, payload: manageForm })} disabled={updateMut.isPending}>
                Save Update
              </Button>
            </div>
          </div>
        </QuickModal>
      )}

      {/* Record Feedback / NPS Modal */}
      {fbOpen && (
        <QuickModal title="Record Patient Feedback / NPS" onClose={() => setFbOpen(false)}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Star Rating (1–5)</label>
                <Select value={fbForm.rating} onChange={(e) => setFbForm({ ...fbForm, rating: e.target.value })} className="mt-1">
                  <option value="1">1 Star — Poor</option>
                  <option value="2">2 Stars — Fair</option>
                  <option value="3">3 Stars — Neutral</option>
                  <option value="4">4 Stars — Good</option>
                  <option value="5">5 Stars — Excellent</option>
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">NPS Score (0–10)</label>
                <Input type="number" min={0} max={10} value={fbForm.npsScore} onChange={(e) => setFbForm({ ...fbForm, npsScore: e.target.value })} className="mt-1" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Department</label>
                <Select value={fbForm.department} onChange={(e) => setFbForm({ ...fbForm, department: e.target.value })} className="mt-1">
                  {departmentOptions.map((d) => <option key={d} value={d}>{d}</option>)}
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Channel</label>
                <Select value={fbForm.channel} onChange={(e) => setFbForm({ ...fbForm, channel: e.target.value })} className="mt-1">
                  <option>Discharge Desk</option>
                  <option>Patient Portal</option>
                  <option>QR Survey</option>
                  <option>SMS Follow-Up</option>
                </Select>
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Patient Comment</label>
              <Input value={fbForm.comment} onChange={(e) => setFbForm({ ...fbForm, comment: e.target.value })} placeholder="Share patient experience highlights..." className="mt-1" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setFbOpen(false)}>Cancel</Button>
              <Button onClick={() => fbMut.mutate()} disabled={fbMut.isPending}>Save Feedback</Button>
            </div>
          </div>
        </QuickModal>
      )}
    </div>
  );
}
