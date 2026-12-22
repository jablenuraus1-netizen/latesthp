import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FileText,
  Plus,
  Search,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal, downloadAuthFile } from '../../components/ui/QuickModal';
import { downloadCsvFile, fmtDateOnly, fmtEnum, sortByNameAsc } from '../../lib/utils';
import {
  HOSPITAL_DEPARTMENT_NAMES,
  QUALITY_INDICATOR_CATEGORIES,
  QUALITY_INDICATOR_UNITS,
} from '../../lib/options';

const INCIDENT_TYPES = [
  'Equipment Malfunction',
  'Medication Error',
  'Needlestick / Sharps Injury',
  'Patient Fall',
  'Pressure Injury',
  'Surgical Site Event',
  'Transfusion Reaction',
  'Other',
] as const;

type TabKey = 'overview' | 'checklist' | 'capa' | 'audits' | 'incidents';

const STD_COLORS: Record<string, string> = {
  NABH: 'bg-emerald-600',
  JCI: 'bg-blue-600',
  ISO: 'bg-indigo-600',
};

const INDICATOR_TONE: Record<string, 'emerald' | 'amber' | 'rose'> = {
  ON_TRACK: 'emerald',
  WATCH: 'amber',
  BREACH: 'rose',
};

const CHECKLIST_TONE: Record<string, 'emerald' | 'amber' | 'rose'> = {
  MET: 'emerald',
  IN_PROGRESS: 'amber',
  GAP: 'rose',
};

const SEVERITY_TONE: Record<string, 'rose' | 'orange' | 'amber' | 'neutral'> = {
  CRITICAL: 'rose',
  HIGH: 'orange',
  MEDIUM: 'amber',
  LOW: 'neutral',
};

export function QualityPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<TabKey>('overview');
  const [search, setSearch] = useState('');
  const [stdFilter, setStdFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [capaModal, setCapaModal] = useState(false);
  const [mockModal, setMockModal] = useState(false);
  const [indicatorModal, setIndicatorModal] = useState(false);
  const [incidentModal, setIncidentModal] = useState(false);

  const [capaForm, setCapaForm] = useState({
    title: '', rootCause: '', actionPlan: '', owner: '', department: 'Inpatient Nursing',
    severity: 'HIGH', dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10), source: 'Internal Audit',
  });
  const [mockForm, setMockForm] = useState({
    title: '', standard: 'NABH', department: 'ICU',
    scheduledDate: new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10),
    leadAuditor: '', focusAreas: '', scope: '',
  });
  const [indForm, setIndForm] = useState({
    name: '', category: 'Infection Control', department: 'Hospital-Wide',
    target: '1.5', actual: '1.2', unit: 'per 1,000 pt-days', direction: 'LOWER_BETTER', period: 'Dec 2026',
  });
  const [incForm, setIncForm] = useState({
    type: 'Patient Fall', severity: 'MEDIUM', department: 'General Ward', reportedBy: '', description: '',
  });

  const { data, isLoading } = useQuery<any>({
    queryKey: ['enterprise', 'quality'],
    queryFn: () => apiFetch('/enterprise/quality'),
  });
  const { data: deptRows = [] } = useQuery<any[]>({
    queryKey: ['departments'],
    queryFn: () => apiFetch('/departments'),
  });

  const departmentOptions = useMemo(() => {
    const names = new Set<string>([
      'General Ward',
      'Hospital-Wide',
      'ICU',
      'Inpatient Nursing',
      'Outpatient Clinic',
      ...HOSPITAL_DEPARTMENT_NAMES,
      ...deptRows.map((d: any) => d.name).filter(Boolean),
    ]);
    return sortByNameAsc(Array.from(names));
  }, [deptRows]);

  const sortedIndCategories = useMemo(() => sortByNameAsc([...QUALITY_INDICATOR_CATEGORIES]), []);
  const sortedIndUnits = useMemo(() => sortByNameAsc([...QUALITY_INDICATOR_UNITS, 'per 1,000 pt-days']), []);
  const sortedIncidentTypes = useMemo(() => sortByNameAsc([...INCIDENT_TYPES]), []);

  const indicators: any[] = data?.indicators ?? [];
  const audits: any[] = data?.audits ?? [];
  const capas: any[] = data?.capas ?? [];
  const incidents: any[] = data?.incidents ?? [];
  const checklist: any[] = data?.checklist ?? [];
  const departmentScores: any[] = data?.departmentScores ?? [];
  const mockAudits: any[] = data?.mockAudits ?? [];
  const summary = data?.summary ?? { byStandard: [] };

  const invalidate = () => qc.invalidateQueries({ queryKey: ['enterprise', 'quality'] });

  const toggleChecklistMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/enterprise/quality/checklist/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => { invalidate(); toast.success('Checklist item updated.'); },
    onError: (e: any) => toast.error(e?.message || 'Failed to update checklist'),
  });

  const createCapaMut = useMutation({
    mutationFn: () => apiFetch('/enterprise/quality/capas', { method: 'POST', body: JSON.stringify(capaForm) }),
    onSuccess: () => { invalidate(); setCapaModal(false); toast.success('CAPA created.'); },
    onError: (e: any) => toast.error(e?.message || 'Failed to create CAPA'),
  });

  const updateCapaStatusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/enterprise/quality/capas/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => { invalidate(); toast.success('CAPA status updated.'); },
    onError: (e: any) => toast.error(e?.message || 'Update failed'),
  });

  const createMockMut = useMutation({
    mutationFn: () => apiFetch('/enterprise/quality/mock-audits', { method: 'POST', body: JSON.stringify(mockForm) }),
    onSuccess: () => { invalidate(); setMockModal(false); toast.success('Mock audit scheduled.'); },
    onError: (e: any) => toast.error(e?.message || 'Failed to schedule audit'),
  });

  const updateMockStatusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/enterprise/quality/mock-audits/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => { invalidate(); toast.success('Mock audit updated.'); },
    onError: (e: any) => toast.error(e?.message || 'Update failed'),
  });

  const createIndMut = useMutation({
    mutationFn: () => apiFetch('/enterprise/quality/indicators', { method: 'POST', body: JSON.stringify(indForm) }),
    onSuccess: () => { invalidate(); setIndicatorModal(false); toast.success('Quality indicator recorded.'); },
    onError: (e: any) => toast.error(e?.message || 'Failed to add indicator'),
  });

  const createIncMut = useMutation({
    mutationFn: () => apiFetch('/enterprise/quality/incidents', { method: 'POST', body: JSON.stringify(incForm) }),
    onSuccess: () => { invalidate(); setIncidentModal(false); toast.success('Safety incident logged.'); },
    onError: (e: any) => toast.error(e?.message || 'Failed to log incident'),
  });

  const q = search.trim().toLowerCase();

  const filteredChecklist = useMemo(() => checklist.filter((item) => {
    if (stdFilter !== 'ALL' && item.standard !== stdFilter) return false;
    if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
    if (!q) return true;
    return [item.code, item.chapter, item.requirement, item.department, item.owner].join(' ').toLowerCase().includes(q);
  }), [checklist, stdFilter, statusFilter, q]);

  const filteredCapas = useMemo(() => capas.filter((c) => {
    if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
    if (!q) return true;
    return [c.code, c.title, c.rootCause, c.owner, c.department, c.source].filter(Boolean).join(' ').toLowerCase().includes(q);
  }), [capas, statusFilter, q]);

  const filteredIndicators = useMemo(() => indicators.filter((ind) => {
    if (statusFilter !== 'ALL' && ind.status !== statusFilter) return false;
    if (!q) return true;
    return [ind.name, ind.category, ind.department, ind.period].filter(Boolean).join(' ').toLowerCase().includes(q);
  }), [indicators, statusFilter, q]);

  const handleExportCsv = () => {
    downloadCsvFile(
      'quality-accreditation-capas.csv',
      ['CAPA Code', 'Title', 'Department', 'Owner', 'Severity', 'Status', 'Due Date'],
      capas.map((c) => [c.code, c.title, c.department, c.owner ?? '', fmtEnum(c.severity), fmtEnum(c.status), fmtDateOnly(c.dueDate)]),
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Quality &amp; Accreditation</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            NABH, JCI &amp; ISO readiness, department compliance scores, patient safety indicators, CAPA tracking, and mock audits.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={handleExportCsv} className="whitespace-nowrap shrink-0">
            <Download className="h-4 w-4" /> Export CAPAs
          </Button>
          <Button variant="secondary" onClick={() => setMockModal(true)} className="whitespace-nowrap shrink-0">
            <Calendar className="h-4 w-4" /> Schedule Mock Audit
          </Button>
          <Button onClick={() => setCapaModal(true)} className="whitespace-nowrap shrink-0">
            <Plus className="h-4 w-4" /> New CAPA
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Accreditation Readiness</p>
          <p className="text-2xl font-bold tabular-nums text-emerald-600 mt-1">{summary.overallReadiness ?? 0}%</p>
          <p className="text-xs text-slate-500 mt-0.5">
            {summary.checklistMet ?? checklist.filter((i) => i.status === 'MET').length} met, {summary.checklistInProgress ?? checklist.filter((i) => i.status === 'IN_PROGRESS').length} in progress of {summary.checklistTotal ?? checklist.length} (weighted)
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Avg Audit Score</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">{summary.avgCompliance ?? 0}%</p>
          <p className="text-xs text-slate-500 mt-0.5">Across {audits.length} formal audits</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Indicators On Track</p>
          <p className="text-2xl font-bold tabular-nums text-blue-600 mt-1">
            {summary.indicatorsOnTrack ?? 0}/{summary.indicatorsTotal ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Infection, fall &amp; med safety</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Open CAPA Items</p>
          <p className="text-2xl font-bold tabular-nums text-amber-600 mt-1">{summary.openCapas ?? 0}</p>
          <p className={`text-xs mt-0.5 ${(summary.overdueCapas ?? 0) > 0 ? 'text-rose-600 font-medium' : 'text-slate-500'}`}>
            {summary.overdueCapas ?? 0} overdue action{summary.overdueCapas === 1 ? '' : 's'}
          </p>
        </Card>
        <Card className="p-4 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Upcoming Mock Audits</p>
          <p className="text-2xl font-bold tabular-nums text-indigo-600 mt-1">{summary.upcomingMockAudits ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">{summary.totalIncidents ?? incidents.length} total · {summary.openIncidents ?? 0} open {summary.openIncidents === 1 ? 'incident' : 'incidents'}</p>
        </Card>
      </div>

      {/* Standard Readiness Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {(summary.byStandard ?? []).map((std: any) => (
          <Card key={std.standard} className="p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="h-4 w-4 text-slate-500 shrink-0" />
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                  {std.standard} Readiness
                </span>
              </div>
              <span className="text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">{std.readinessPct}%</span>
            </div>
            <div className="mt-2.5 h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div className={`h-full rounded-full transition-all ${STD_COLORS[std.standard] ?? 'bg-emerald-600'}`} style={{ width: `${std.readinessPct}%` }} />
            </div>
            <div className="mt-2 flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
              <span>{std.met} Met</span>
              <span aria-hidden="true">·</span>
              <span>{std.inProgress} In Progress</span>
              <span aria-hidden="true">·</span>
              <span className={std.gaps > 0 ? 'text-rose-600 font-medium' : ''}>{std.gaps} {std.gaps === 1 ? 'Gap' : 'Gaps'}</span>
            </div>
          </Card>
        ))}
      </div>

      {/* Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
          {([
            ['overview', 'Overview & Indicators'],
            ['checklist', `Checklist (${checklist.length})`],
            ['capa', `CAPA Tracker (${capas.length})`],
            ['audits', `Mock Audits & Reports`],
            ['incidents', `Incidents (${incidents.length})`],
          ] as [TabKey, string][]).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => { setTab(k); setStatusFilter('ALL'); }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
                tab === k
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {(tab === 'overview' || tab === 'checklist' || tab === 'capa') && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-56">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search standards, owner..."
                className="pl-8 py-1.5 text-xs"
              />
            </div>
            {tab === 'checklist' && (
              <Select value={stdFilter} onChange={(e) => setStdFilter(e.target.value)} className="w-28 py-1.5 text-xs">
                <option value="ALL">All Std</option>
                <option value="ISO">ISO</option>
                <option value="JCI">JCI</option>
                <option value="NABH">NABH</option>
              </Select>
            )}
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-36 py-1.5 text-xs">
              <option value="ALL">All Statuses</option>
              {tab === 'overview' && (
                <>
                  <option value="BREACH">Breach</option>
                  <option value="ON_TRACK">On Track</option>
                  <option value="WATCH">Watch</option>
                </>
              )}
              {tab === 'checklist' && (
                <>
                  <option value="GAP">Gap</option>
                  <option value="IN_PROGRESS">In Progress</option>
                  <option value="MET">Met</option>
                </>
              )}
              {tab === 'capa' && (
                <>
                  <option value="CLOSED">Closed</option>
                  <option value="IN_PROGRESS">In Progress</option>
                  <option value="OPEN">Open</option>
                </>
              )}
            </Select>
          </div>
        )}
      </div>

      {isLoading ? (
        <Card className="p-10 text-center text-sm text-slate-500">Loading quality &amp; accreditation data...</Card>
      ) : tab === 'overview' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {/* Department Compliance Score Bars */}
            <Card className="p-5">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Department Compliance Scores</h2>
                  <p className="text-xs text-slate-500">Target accreditation threshold: 90%</p>
                </div>
              </div>
              <div className="space-y-3.5">
                {departmentScores.map((d) => (
                  <div key={d.department}>
                    <div className="flex items-center justify-between gap-2 text-xs mb-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-medium text-slate-800 dark:text-slate-200 truncate">{d.department}</span>
                        <span className="text-slate-400 shrink-0">{d.standard}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 tabular-nums">
                        {d.openGaps > 0 && <span className="text-rose-600">{d.openGaps} gap{d.openGaps > 1 ? 's' : ''}</span>}
                        <span className={`font-semibold ${d.score >= 90 ? 'text-emerald-600' : d.score >= 80 ? 'text-amber-600' : 'text-rose-600'}`}>
                          {d.score}%
                        </span>
                      </div>
                    </div>
                    <div className="relative h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${d.score >= 90 ? 'bg-emerald-500' : d.score >= 80 ? 'bg-amber-500' : 'bg-rose-500'}`}
                        style={{ width: `${Math.min(100, d.score)}%` }}
                      />
                      <div className="absolute top-0 bottom-0 w-0.5 bg-slate-400/70" style={{ left: '90%' }} title="Target 90%" />
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            {/* Department Score Chart */}
            <Card className="p-5 flex flex-col">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Readiness Comparison</h2>
                  <p className="text-xs text-slate-500">Latest audit &amp; checklist rollup by unit</p>
                </div>
              </div>
              <div className="flex-1 min-h-[260px]">
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={departmentScores} margin={{ top: 8, right: 12, left: -12, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="department" tick={{ fontSize: 11 }} angle={-18} textAnchor="end" interval={0} height={54} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                    <Tooltip formatter={(val: number) => [`${val}%`, 'Compliance']} />
                    <Bar dataKey="score" radius={[4, 4, 0, 0]}>
                      {departmentScores.map((entry) => (
                        <Cell key={entry.department} fill={entry.score >= 90 ? '#10b981' : entry.score >= 80 ? '#f59e0b' : '#e11d48'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          {/* Quality Indicator Tracking */}
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Patient Safety &amp; Quality Indicators</h2>
                <p className="text-xs text-slate-500">Tracking infection rate, fall rate, medication error rate, and clinical targets</p>
              </div>
              <Button variant="secondary" onClick={() => setIndicatorModal(true)} className="whitespace-nowrap shrink-0 text-xs py-1.5">
                <Plus className="h-3.5 w-3.5" /> Log Indicator
              </Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 uppercase">
                  <tr>
                    <th className="text-left px-4 py-3 font-medium">Indicator</th>
                    <th className="text-left px-4 py-3 font-medium">Category &amp; Dept</th>
                    <th className="text-right px-4 py-3 font-medium">Target</th>
                    <th className="text-right px-4 py-3 font-medium">Actual</th>
                    <th className="text-left px-4 py-3 font-medium">Trend</th>
                    <th className="text-left px-4 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredIndicators.map((ind) => (
                    <tr key={ind.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{ind.name}</p>
                        <p className="text-xs text-slate-500">{ind.period} · {ind.direction === 'LOWER_BETTER' ? 'Lower is better' : 'Higher is better'}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        <div>{ind.category}</div>
                        <div className="text-slate-400">{ind.department}</div>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {ind.direction === 'LOWER_BETTER' ? '≤ ' : '≥ '}{ind.target}{ind.unit === '%' ? '%' : ` ${ind.unit}`}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {ind.actual}{ind.unit === '%' ? '%' : ` ${ind.unit}`}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">
                          {String(ind.trend).startsWith('+') && ind.direction === 'LOWER_BETTER' ? (
                            <TrendingUp className="h-3.5 w-3.5 text-rose-500" />
                          ) : (
                            <TrendingDown className="h-3.5 w-3.5 text-emerald-500" />
                          )}
                          {ind.trend}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge tone={INDICATOR_TONE[ind.status] ?? 'neutral'}>{fmtEnum(ind.status)}</Badge>
                      </td>
                    </tr>
                  ))}
                  {filteredIndicators.length === 0 && (
                    <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">No indicators match your filters.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : tab === 'checklist' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="text-left px-4 py-3 font-medium">Standard</th>
                  <th className="text-left px-4 py-3 font-medium">Requirement</th>
                  <th className="text-left px-4 py-3 font-medium">Unit &amp; Owner</th>
                  <th className="text-left px-4 py-3 font-medium">Status</th>
                  <th className="text-right px-4 py-3 font-medium">Update</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredChecklist.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 whitespace-nowrap align-top">
                      <Badge tone={item.standard === 'NABH' ? 'emerald' : item.standard === 'JCI' ? 'blue' : 'indigo'}>{item.standard}</Badge>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{item.requirement}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{item.chapter}{item.evidenceNote ? ` · ${item.evidenceNote}` : ''}</p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap align-top text-xs">
                      <p className="font-medium text-slate-700 dark:text-slate-300">{item.department}</p>
                      <p className="text-slate-500">{item.owner}</p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap align-top">
                      <Badge tone={CHECKLIST_TONE[item.status] ?? 'neutral'}>{fmtEnum(item.status)}</Badge>
                      {item.dueDate && item.status !== 'MET' && (
                        <p className="text-[11px] text-slate-500 mt-1 tabular-nums">Due {fmtDateOnly(item.dueDate)}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap align-top text-right">
                      <Select
                        value={item.status}
                        onChange={(e) => toggleChecklistMut.mutate({ id: item.id, status: e.target.value })}
                        className="w-32 py-1 text-xs inline-block"
                      >
                        <option value="GAP">Gap</option>
                        <option value="IN_PROGRESS">In Progress</option>
                        <option value="MET">Met</option>
                      </Select>
                    </td>
                  </tr>
                ))}
                {filteredChecklist.length === 0 && (
                  <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">No checklist items match your filter.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      ) : tab === 'capa' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="text-left px-4 py-3 font-medium">Root Cause &amp; Action Plan</th>
                  <th className="text-left px-4 py-3 font-medium">Source</th>
                  <th className="text-left px-4 py-3 font-medium">Owner / Unit</th>
                  <th className="text-left px-4 py-3 font-medium">Due Date</th>
                  <th className="text-left px-4 py-3 font-medium">Severity</th>
                  <th className="text-left px-4 py-3 font-medium">Status</th>
                  <th className="text-right px-4 py-3 font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredCapas.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 align-top min-w-[240px]">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{c.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5">Root cause: {c.rootCause}</p>
                      <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-0.5">Plan: {c.actionPlan}</p>
                    </td>
                    <td className="px-4 py-3 align-top whitespace-nowrap text-xs text-slate-600 dark:text-slate-300">
                      {c.source || 'Internal Audit'}
                    </td>
                    <td className="px-4 py-3 align-top whitespace-nowrap text-xs">
                      <p className="font-medium text-slate-800 dark:text-slate-200">{c.owner || 'Unassigned'}</p>
                      <p className="text-slate-500">{c.department}</p>
                    </td>
                    <td className="px-4 py-3 align-top whitespace-nowrap tabular-nums text-xs">
                      <p className={c.overdue ? 'text-rose-600 font-semibold' : 'text-slate-700 dark:text-slate-300'}>
                        {fmtDateOnly(c.dueDate)}
                      </p>
                      <p className={`mt-0.5 ${c.overdue ? 'text-rose-600' : 'text-slate-500'}`}>
                        {c.status === 'CLOSED'
                          ? 'Completed'
                          : c.overdue
                            ? `${Math.abs(c.daysUntilDue)}d overdue`
                            : `${c.daysUntilDue}d left`}
                      </p>
                    </td>
                    <td className="px-4 py-3 align-top whitespace-nowrap">
                      <Badge tone={SEVERITY_TONE[c.severity] ?? 'neutral'}>{fmtEnum(c.severity)}</Badge>
                    </td>
                    <td className="px-4 py-3 align-top whitespace-nowrap">
                      <Badge tone={c.status === 'CLOSED' ? 'emerald' : c.status === 'IN_PROGRESS' ? 'amber' : 'rose'}>
                        {fmtEnum(c.status)}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 align-top whitespace-nowrap text-right">
                      <Select
                        value={c.status}
                        onChange={(e) => updateCapaStatusMut.mutate({ id: c.id, status: e.target.value })}
                        className="w-32 py-1 text-xs inline-block"
                      >
                        <option value="CLOSED">Closed</option>
                        <option value="IN_PROGRESS">In Progress</option>
                        <option value="OPEN">Open</option>
                      </Select>
                    </td>
                  </tr>
                ))}
                {filteredCapas.length === 0 && (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">No CAPA records found.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      ) : tab === 'audits' ? (
        <div className="space-y-4">
          {/* Upcoming Mock Audits */}
          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Upcoming Mock-Audit Schedule</h2>
                <p className="text-xs text-slate-500">Pre-survey tracer walks across critical hospital units</p>
              </div>
              <Button variant="secondary" onClick={() => setMockModal(true)} className="text-xs py-1.5 whitespace-nowrap shrink-0">
                <Plus className="h-3.5 w-3.5" /> Add Mock Audit
              </Button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {mockAudits.map((m) => (
                <div key={m.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-sm text-slate-900 dark:text-slate-100">{m.title}</p>
                      <Badge tone={m.status === 'COMPLETED' ? 'emerald' : m.status === 'IN_PROGRESS' ? 'amber' : 'blue'}>
                        {fmtEnum(m.status)}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">{m.standard} · {m.department} · Lead: {m.leadAuditor}</p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-2">{m.scope}</p>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                      <Clock className="h-3.5 w-3.5" /> {fmtDateOnly(m.scheduledDate)}
                    </span>
                    <Select
                      value={m.status}
                      onChange={(e) => updateMockStatusMut.mutate({ id: m.id, status: e.target.value })}
                      className="w-32 py-1 text-xs"
                    >
                      <option value="COMPLETED">Completed</option>
                      <option value="IN_PROGRESS">In Progress</option>
                      <option value="SCHEDULED">Scheduled</option>
                    </Select>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* Completed Audit History with PDF */}
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Completed Accreditation Audits</h2>
              <p className="text-xs text-slate-500">Download official PDF audit reports for survey binders</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 uppercase">
                  <tr>
                    <th className="text-left px-4 py-3 font-medium">Standard</th>
                    <th className="text-left px-4 py-3 font-medium">Audit Area &amp; Findings</th>
                    <th className="text-left px-4 py-3 font-medium">Lead Auditor</th>
                    <th className="text-right px-4 py-3 font-medium">Score</th>
                    <th className="text-left px-4 py-3 font-medium">Date</th>
                    <th className="text-right px-4 py-3 font-medium">Report</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {audits.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge tone={a.standard === 'NABH' ? 'emerald' : a.standard === 'JCI' ? 'blue' : 'indigo'}>{a.standard}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{a.area}</p>
                        <p className="text-xs text-slate-500 mt-0.5">{a.findings || 'No critical non-conformities recorded.'}</p>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-600 dark:text-slate-300">{a.leadAuditor}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-right tabular-nums font-semibold text-slate-900 dark:text-slate-100">{a.score}%</td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-500 tabular-nums">{fmtDateOnly(a.auditedAt)}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-right">
                        <Button
                          variant="secondary"
                          onClick={() => downloadAuthFile(`/api/enterprise/quality/${a.id}/pdf`, `quality-audit-${a.standard}.pdf`)}
                          className="text-xs py-1 px-2.5 whitespace-nowrap shrink-0"
                        >
                          <FileText className="h-3.5 w-3.5" /> Audit PDF
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Safety Incident &amp; Near-Miss Log</h2>
              <p className="text-xs text-slate-500">Non-punitive safety reporting linked to CAPA investigations</p>
            </div>
            <Button variant="secondary" onClick={() => setIncidentModal(true)} className="text-xs py-1.5 whitespace-nowrap shrink-0">
              <AlertTriangle className="h-3.5 w-3.5" /> Report Incident
            </Button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="text-left px-4 py-3 font-medium">Event &amp; Description</th>
                  <th className="text-left px-4 py-3 font-medium">Unit / Reporter</th>
                  <th className="text-left px-4 py-3 font-medium">Severity</th>
                  <th className="text-left px-4 py-3 font-medium">Status</th>
                  <th className="text-left px-4 py-3 font-medium">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {incidents.map((inc) => (
                  <tr key={inc.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{inc.type}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{inc.description}</p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs">
                      <p className="text-slate-800 dark:text-slate-200">{inc.department}</p>
                      <p className="text-slate-500">{inc.reportedBy || 'Anonymous'}</p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap"><Badge tone={SEVERITY_TONE[inc.severity] ?? 'neutral'}>{fmtEnum(inc.severity)}</Badge></td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge tone={inc.status === 'CLOSED' ? 'emerald' : inc.status === 'INVESTIGATING' ? 'amber' : 'rose'}>
                        {fmtEnum(inc.status)}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-500 tabular-nums">{fmtDateOnly(inc.occurredAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Modals */}
      {capaModal && (
        <QuickModal title="Create Corrective & Preventive Action (CAPA)" onClose={() => setCapaModal(false)}>
          <div className="space-y-3">
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Action Title</label>
              <Input value={capaForm.title} onChange={(e) => setCapaForm({ ...capaForm, title: e.target.value })} placeholder="e.g. Standardize bedside fall-risk reassessment" className="mt-1" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Department</label>
                <Select value={capaForm.department} onChange={(e) => setCapaForm({ ...capaForm, department: e.target.value })} className="mt-1">
                  {departmentOptions.map((d) => <option key={d} value={d}>{d}</option>)}
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Owner</label>
                <Input value={capaForm.owner} onChange={(e) => setCapaForm({ ...capaForm, owner: e.target.value })} placeholder="e.g. Senior Nurse Lead" className="mt-1" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Severity</label>
                <Select value={capaForm.severity} onChange={(e) => setCapaForm({ ...capaForm, severity: e.target.value })} className="mt-1">
                  <option value="CRITICAL">Critical</option>
                  <option value="HIGH">High</option>
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Due Date</label>
                <Input type="date" value={capaForm.dueDate} onChange={(e) => setCapaForm({ ...capaForm, dueDate: e.target.value })} className="mt-1" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Source</label>
                <Select value={capaForm.source} onChange={(e) => setCapaForm({ ...capaForm, source: e.target.value })} className="mt-1">
                  <option value="Accreditation Survey">Accreditation Survey</option>
                  <option value="Incident Report">Incident Report</option>
                  <option value="Internal Audit">Internal Audit</option>
                  <option value="Patient Grievance">Patient Grievance</option>
                </Select>
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Root Cause</label>
              <Input value={capaForm.rootCause} onChange={(e) => setCapaForm({ ...capaForm, rootCause: e.target.value })} className="mt-1" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Corrective &amp; Preventive Action Plan</label>
              <Input value={capaForm.actionPlan} onChange={(e) => setCapaForm({ ...capaForm, actionPlan: e.target.value })} className="mt-1" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setCapaModal(false)}>Cancel</Button>
              <Button onClick={() => createCapaMut.mutate()} disabled={createCapaMut.isPending}>
                <ClipboardCheck className="h-4 w-4" /> Save CAPA
              </Button>
            </div>
          </div>
        </QuickModal>
      )}

      {mockModal && (
        <QuickModal title="Schedule Mock Accreditation Audit" onClose={() => setMockModal(false)}>
          <div className="space-y-3">
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Audit Title</label>
              <Input value={mockForm.title} onChange={(e) => setMockForm({ ...mockForm, title: e.target.value })} placeholder="e.g. Emergency Resuscitation Readiness Walk" className="mt-1" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Standard</label>
                <Select value={mockForm.standard} onChange={(e) => setMockForm({ ...mockForm, standard: e.target.value })} className="mt-1">
                  <option value="ISO">ISO</option>
                  <option value="JCI">JCI</option>
                  <option value="NABH">NABH</option>
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Department</label>
                <Select value={mockForm.department} onChange={(e) => setMockForm({ ...mockForm, department: e.target.value })} className="mt-1">
                  {departmentOptions.map((d) => <option key={d} value={d}>{d}</option>)}
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Scheduled Date</label>
                <Input type="date" value={mockForm.scheduledDate} onChange={(e) => setMockForm({ ...mockForm, scheduledDate: e.target.value })} className="mt-1" />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Lead Auditor</label>
              <Input value={mockForm.leadAuditor} onChange={(e) => setMockForm({ ...mockForm, leadAuditor: e.target.value })} placeholder="e.g. Dr. Mehjabin Sultana" className="mt-1" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Scope &amp; Focus Areas</label>
              <Input value={mockForm.scope} onChange={(e) => setMockForm({ ...mockForm, scope: e.target.value })} placeholder="Tracer checks, documentation, crash carts..." className="mt-1" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setMockModal(false)}>Cancel</Button>
              <Button onClick={() => createMockMut.mutate()} disabled={createMockMut.isPending}>Schedule Audit</Button>
            </div>
          </div>
        </QuickModal>
      )}

      {indicatorModal && (
        <QuickModal title="Log Quality / Safety Indicator" onClose={() => setIndicatorModal(false)}>
          <div className="space-y-3">
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Indicator Name</label>
              <Input value={indForm.name} onChange={(e) => setIndForm({ ...indForm, name: e.target.value })} placeholder="e.g. CAUTI Rate" className="mt-1" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Category</label>
                <Select value={indForm.category} onChange={(e) => setIndForm({ ...indForm, category: e.target.value })} className="mt-1">
                  {sortedIndCategories.map((c) => <option key={c} value={c}>{c}</option>)}
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Department</label>
                <Select value={indForm.department} onChange={(e) => setIndForm({ ...indForm, department: e.target.value })} className="mt-1">
                  {departmentOptions.map((d) => <option key={d} value={d}>{d}</option>)}
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Target</label>
                <Input type="number" step="0.01" value={indForm.target} onChange={(e) => setIndForm({ ...indForm, target: e.target.value })} className="mt-1" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Actual</label>
                <Input type="number" step="0.01" value={indForm.actual} onChange={(e) => setIndForm({ ...indForm, actual: e.target.value })} className="mt-1" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Direction</label>
                <Select value={indForm.direction} onChange={(e) => setIndForm({ ...indForm, direction: e.target.value })} className="mt-1">
                  <option value="HIGHER_BETTER">Higher is Better</option>
                  <option value="LOWER_BETTER">Lower is Better</option>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Unit</label>
                <Select value={indForm.unit} onChange={(e) => setIndForm({ ...indForm, unit: e.target.value })} className="mt-1">
                  {sortedIndUnits.map((u) => <option key={u} value={u}>{u}</option>)}
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Period</label>
                <Input value={indForm.period} onChange={(e) => setIndForm({ ...indForm, period: e.target.value })} className="mt-1" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setIndicatorModal(false)}>Cancel</Button>
              <Button onClick={() => createIndMut.mutate()} disabled={createIndMut.isPending}>
                <CheckCircle2 className="h-4 w-4" /> Save Indicator
              </Button>
            </div>
          </div>
        </QuickModal>
      )}

      {incidentModal && (
        <QuickModal title="Report Safety Incident / Near Miss" onClose={() => setIncidentModal(false)}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Event Type</label>
                <Select value={incForm.type} onChange={(e) => setIncForm({ ...incForm, type: e.target.value })} className="mt-1">
                  {sortedIncidentTypes.map((t) => <option key={t} value={t}>{t}</option>)}
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Severity</label>
                <Select value={incForm.severity} onChange={(e) => setIncForm({ ...incForm, severity: e.target.value })} className="mt-1">
                  <option value="CRITICAL">Critical</option>
                  <option value="HIGH">High</option>
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Department</label>
                <Select value={incForm.department} onChange={(e) => setIncForm({ ...incForm, department: e.target.value })} className="mt-1">
                  {departmentOptions.map((d) => <option key={d} value={d}>{d}</option>)}
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Reported By</label>
                <Input value={incForm.reportedBy} onChange={(e) => setIncForm({ ...incForm, reportedBy: e.target.value })} placeholder="Staff name or role" className="mt-1" />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Description</label>
              <Input value={incForm.description} onChange={(e) => setIncForm({ ...incForm, description: e.target.value })} placeholder="Factual summary of event and immediate action" className="mt-1" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setIncidentModal(false)}>Cancel</Button>
              <Button onClick={() => createIncMut.mutate()} disabled={createIncMut.isPending}>Submit Report</Button>
            </div>
          </div>
        </QuickModal>
      )}
    </div>
  );
}
