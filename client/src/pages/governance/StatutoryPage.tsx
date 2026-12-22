import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock,
  Download,
  FileCheck2,
  FileText,
  Plus,
  Search,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { downloadCsvFile, fmtDateOnly, fmtEnum } from '../../lib/utils';

const CATEGORIES = [
  'Biomedical Waste',
  'Birth/Death Registry',
  'Narcotics/Controlled Drugs',
  'Notifiable Diseases',
  'Radiation Safety',
] as const;

const STATUS_TONE: Record<string, 'neutral' | 'blue' | 'emerald' | 'rose'> = {
  DRAFT: 'neutral',
  SUBMITTED: 'blue',
  ACKNOWLEDGED: 'emerald',
  OVERDUE: 'rose',
};

const CAT_TONE: Record<string, 'indigo' | 'rose' | 'amber' | 'orange' | 'teal'> = {
  'Birth/Death Registry': 'indigo',
  'Notifiable Diseases': 'rose',
  'Biomedical Waste': 'amber',
  'Narcotics/Controlled Drugs': 'orange',
  'Radiation Safety': 'teal',
};

function fmtDueCountdown(days: number, status: string): string {
  if (status === 'ACKNOWLEDGED') return 'Acknowledged';
  if (status === 'SUBMITTED') return 'Awaiting Ack.';
  if (days < 0) return `Overdue ${Math.abs(days)}d`;
  if (days === 0) return 'Due today';
  return `Due in ${days}d`;
}

export function StatutoryPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'filings' | 'calendar'>('filings');
  const [periodFilter, setPeriodFilter] = useState('ALL');
  const [catFilter, setCatFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [previewFiling, setPreviewFiling] = useState<any | null>(null);
  const [newOpen, setNewOpen] = useState(false);

  const [form, setForm] = useState({
    category: 'Birth/Death Registry',
    title: '',
    authority: 'Civil Registration & Vital Statistics Office',
    frequency: 'Monthly',
    period: 'Dec 2026',
    dueDate: '',
    preparedBy: '',
    recordCount: '25',
    notes: '',
  });

  const { data, isLoading, isError, refetch } = useQuery<any>({
    queryKey: ['enterprise', 'statutory', periodFilter],
    queryFn: () => apiFetch(`/enterprise/statutory${periodFilter !== 'ALL' ? `?period=${encodeURIComponent(periodFilter)}` : ''}`),
  });

  const filings: any[] = data?.filings ?? [];
  const periods: string[] = data?.periods ?? [];
  const calendar: any[] = data?.calendar ?? [];
  const summary = data?.summary ?? {};

  const invalidate = () => qc.invalidateQueries({ queryKey: ['enterprise', 'statutory'] });

  const createMut = useMutation({
    mutationFn: () => apiFetch('/enterprise/statutory', {
      method: 'POST',
      body: JSON.stringify({
        ...form,
        title: form.title.trim() || `${form.category} Return — ${form.period}`,
        recordCount: Number(form.recordCount || 0),
      }),
    }),
    onSuccess: () => {
      invalidate();
      setNewOpen(false);
      setForm({
        category: 'Birth/Death Registry',
        title: '',
        authority: 'Civil Registration & Vital Statistics Office',
        frequency: 'Monthly',
        period: 'Dec 2026',
        dueDate: '',
        preparedBy: '',
        recordCount: '25',
        notes: '',
      });
      toast.success('Statutory filing added to calendar.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to create filing'),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/enterprise/statutory/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      invalidate();
      setPreviewFiling(null);
      toast.success('Filing status updated.');
    },
    onError: (e: any) => toast.error(e?.message || 'Status update failed'),
  });

  const filteredFilings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return filings.filter((f) => {
      if (periodFilter !== 'ALL' && f.period !== periodFilter) return false;
      if (catFilter !== 'ALL' && f.category !== catFilter) return false;
      if (statusFilter !== 'ALL' && f.status !== statusFilter) return false;
      if (!q) return true;
      return [f.filingCode, f.title, f.category, f.authority, f.period, f.preparedBy, f.ackNumber]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [filings, periodFilter, catFilter, statusFilter, search]);

  const filteredCalendar = useMemo(() => {
    const q = search.trim().toLowerCase();
    return calendar.filter((c) => {
      if (periodFilter !== 'ALL' && c.period !== periodFilter) return false;
      if (catFilter !== 'ALL' && c.category !== catFilter) return false;
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (!q) return true;
      return [c.filingCode, c.title, c.category, c.authority, c.period]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [calendar, periodFilter, catFilter, statusFilter, search]);

  const handleExportAll = () => {
    downloadCsvFile(
      `statutory-filings-${periodFilter === 'ALL' ? 'all' : periodFilter.replace(/\s+/g, '-')}.csv`,
      ['Code', 'Category', 'Title', 'Authority', 'Period', 'Frequency', 'Due Date', 'Status', 'Ack Number', 'Records'],
      filteredFilings.map((f) => [f.filingCode, f.category, f.title, f.authority, f.period, f.frequency, f.dueDate, fmtEnum(f.status), f.ackNumber ?? '', f.recordCount]),
    );
  };

  const handleExportSingle = (f: any) => {
    downloadCsvFile(
      `${f.filingCode.toLowerCase()}-summary.csv`,
      ['Field', 'Value'],
      [
        ['Filing Reference', f.filingCode],
        ['Category', f.category],
        ['Title', f.title],
        ['Regulatory Authority', f.authority],
        ['Reporting Period', f.period],
        ['Frequency', f.frequency],
        ['Due Date', f.dueDate],
        ['Status', fmtEnum(f.status)],
        ['Prepared By', f.preparedBy],
        ['Submitted At', f.submittedAt ?? 'Not yet submitted'],
        ['Acknowledgment Ref', f.ackNumber ?? 'Pending'],
        ['Record Count', f.recordCount],
        ...(f.keyMetrics ?? []).map((m: any) => [m.label, m.value]),
        ['Notes', f.notes ?? ''],
      ],
    );
    toast.success(`Exported ${f.filingCode} summary CSV.`);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Statutory &amp; Regulatory Reporting</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Regulatory filing calendar covering vital events, notifiable diseases, biomedical waste, controlled drugs, and radiation safety returns.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={periodFilter}
            onChange={(e) => setPeriodFilter(e.target.value)}
            className="w-36 py-1.5 text-xs"
            aria-label="Reporting period"
          >
            <option value="ALL">All Periods</option>
            {periods.map((p) => <option key={p} value={p}>{p}</option>)}
          </Select>
          <Button variant="secondary" onClick={handleExportAll} className="whitespace-nowrap shrink-0">
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Button onClick={() => setNewOpen(true)} className="whitespace-nowrap shrink-0">
            <Plus className="h-4 w-4" /> New Filing
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Filings in Scope</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">{summary.total ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">{periodFilter === 'ALL' ? 'Across all periods' : periodFilter}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Acknowledged</p>
          <p className="text-2xl font-bold tabular-nums text-emerald-600 mt-1">{summary.acknowledged ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{summary.submitted ?? 0} awaiting ack.</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Drafts Pending</p>
          <p className="text-2xl font-bold tabular-nums text-amber-600 mt-1">{summary.drafts ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{summary.dueNext14Days ?? 0} due within 14 days</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Overdue Filings</p>
          <p className={`text-2xl font-bold tabular-nums mt-1 ${(summary.overdue ?? 0) > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
            {summary.overdue ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Immediate submission needed</p>
        </Card>
        <Card className="p-4 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500">Submission Rate</p>
          <p className="text-2xl font-bold tabular-nums text-indigo-600 mt-1">{summary.onTimeRate ?? 100}%</p>
          <p className="text-xs text-slate-500 mt-0.5">Submitted or acknowledged</p>
        </Card>
      </div>

      {/* Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setTab('filings')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'filings' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Filing Registry ({filteredFilings.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('calendar')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'calendar' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Filing Calendar ({filteredCalendar.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-48">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search filing, agency..."
              className="pl-8 py-1.5 text-xs"
            />
          </div>
          <Select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="w-48 py-1.5 text-xs">
            <option value="ALL">All Categories</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-36 py-1.5 text-xs">
            <option value="ALL">All Statuses</option>
            <option value="ACKNOWLEDGED">Acknowledged</option>
            <option value="DRAFT">Draft</option>
            <option value="OVERDUE">Overdue</option>
            <option value="SUBMITTED">Submitted</option>
          </Select>
        </div>
      </div>

      {/* Main Content */}
      {isError ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-rose-600 mb-3">Unable to load statutory filings.</p>
          <Button variant="secondary" onClick={() => refetch()}>Retry</Button>
        </Card>
      ) : isLoading ? (
        <Card className="p-10 text-center text-sm text-slate-500">Loading statutory reporting calendar...</Card>
      ) : tab === 'filings' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs table-auto">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-[10px] text-slate-500 uppercase">
                <tr>
                  <th className="px-2.5 py-2.5 text-left font-medium">Filing &amp; Authority</th>
                  <th className="px-2 py-2.5 text-left font-medium">Category</th>
                  <th className="px-2 py-2.5 text-left font-medium">Period</th>
                  <th className="px-2 py-2.5 text-left font-medium">Due Date</th>
                  <th className="px-2 py-2.5 text-left font-medium">Status</th>
                  <th className="px-2 py-2.5 text-left font-medium">Ack. Ref</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredFilings.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      No statutory filings match your selected period or filters.
                    </td>
                  </tr>
                ) : filteredFilings.map((f) => (
                  <tr key={f.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-2.5 py-2.5 max-w-[205px]">
                      <div className="flex items-start gap-1.5">
                        <FileText className="h-3.5 w-3.5 text-slate-400 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 dark:text-slate-100 leading-snug">{f.title}</p>
                          <p className="text-[11px] text-slate-500">{f.authority}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-2 py-2.5">
                      <Badge tone={CAT_TONE[f.category] ?? 'neutral'}>{f.category}</Badge>
                    </td>
                    <td className="px-2 py-2.5 whitespace-nowrap text-[11px]">
                      <p className="font-medium text-slate-800 dark:text-slate-200 tabular-nums">{f.period}</p>
                      <p className="text-slate-500">{f.frequency}</p>
                    </td>
                    <td className="px-2 py-2.5 whitespace-nowrap text-[11px] tabular-nums">
                      <p className="font-medium text-slate-800 dark:text-slate-200">{fmtDateOnly(f.dueDate)}</p>
                      <p className={f.status === 'OVERDUE' ? 'text-rose-600 font-semibold' : 'text-slate-500'}>
                        {fmtDueCountdown(f.daysUntilDue, f.status)}
                      </p>
                    </td>
                    <td className="px-2 py-2.5 whitespace-nowrap">
                      <Badge tone={STATUS_TONE[f.status] ?? 'neutral'}>{fmtEnum(f.status)}</Badge>
                    </td>
                    <td className="px-2 py-2.5 text-[11px] tabular-nums text-slate-600 dark:text-slate-300 max-w-[100px] truncate" title={f.ackNumber ?? undefined}>
                      {f.ackNumber ?? '—'}
                    </td>
                    <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="secondary"
                          onClick={() => setPreviewFiling(f)}
                          className="text-[11px] px-2 py-1 whitespace-nowrap shrink-0"
                        >
                          Preview
                        </Button>
                        {(f.status === 'DRAFT' || f.status === 'OVERDUE') && (
                          <Button
                            disabled={statusMut.isPending}
                            onClick={() => statusMut.mutate({ id: f.id, status: 'SUBMITTED' })}
                            className="text-[11px] px-2 py-1 whitespace-nowrap shrink-0"
                          >
                            Submit
                          </Button>
                        )}
                        {f.status === 'SUBMITTED' && (
                          <Button
                            disabled={statusMut.isPending}
                            onClick={() => statusMut.mutate({ id: f.id, status: 'ACKNOWLEDGED' })}
                            className="text-[11px] px-2 py-1 whitespace-nowrap shrink-0"
                          >
                            Acknowledge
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
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredCalendar.length === 0 ? (
            <Card className="p-8 text-center text-sm text-slate-500 col-span-full">
              No scheduled regulatory deadlines match your filters.
            </Card>
          ) : filteredCalendar.map((item) => {
            const full = filings.find((x) => x.id === item.id);
            return (
              <Card key={item.id} className="p-4 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500 tabular-nums">{item.period} · {item.frequency}</span>
                    <Badge tone={STATUS_TONE[item.status] ?? 'neutral'}>{fmtEnum(item.status)}</Badge>
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1.5">{item.title}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">{item.authority}</p>
                </div>
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs tabular-nums">
                    <CalendarClock className={`h-3.5 w-3.5 ${item.status === 'OVERDUE' ? 'text-rose-600' : 'text-slate-400'}`} />
                    <span className={item.status === 'OVERDUE' ? 'text-rose-600 font-semibold' : 'text-slate-700 dark:text-slate-300'}>
                      {fmtDateOnly(item.dueDate)}
                    </span>
                    <span className="text-slate-400">· {fmtDueCountdown(item.daysUntilDue, item.status)}</span>
                  </div>
                  {full && (
                    <Button
                      variant="secondary"
                      onClick={() => setPreviewFiling(full)}
                      className="text-xs px-2.5 py-1 whitespace-nowrap shrink-0"
                    >
                      Open
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Summary / Export Preview Modal */}
      {previewFiling && (
        <QuickModal title={`Filing Summary — ${previewFiling.filingCode}`} onClose={() => setPreviewFiling(null)} size="lg">
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">{previewFiling.title}</h3>
                <p className="text-xs text-slate-500 mt-0.5">{previewFiling.authority} · {previewFiling.category}</p>
              </div>
              <Badge tone={STATUS_TONE[previewFiling.status] ?? 'neutral'}>{fmtEnum(previewFiling.status)}</Badge>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <p className="text-slate-500">Reporting Period</p>
                <p className="font-medium tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">{previewFiling.period} ({previewFiling.frequency})</p>
              </div>
              <div>
                <p className="text-slate-500">Due Date</p>
                <p className="font-medium tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">{fmtDateOnly(previewFiling.dueDate)}</p>
              </div>
              <div>
                <p className="text-slate-500">Prepared By</p>
                <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">{previewFiling.preparedBy}</p>
              </div>
              <div>
                <p className="text-slate-500">Submitted On</p>
                <p className="font-medium tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {previewFiling.submittedAt ? fmtDateOnly(previewFiling.submittedAt) : 'Not submitted'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Acknowledgment Ref</p>
                <p className="font-medium tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">{previewFiling.ackNumber ?? 'Pending'}</p>
              </div>
              <div>
                <p className="text-slate-500">Records Included</p>
                <p className="font-medium tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">{previewFiling.recordCount}</p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
              <p className="text-xs font-medium text-slate-500 mb-2">Included Statutory Metrics</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(previewFiling.keyMetrics ?? []).map((m: any) => (
                  <div key={m.label} className="rounded-lg bg-slate-50 dark:bg-slate-800/50 px-3 py-2.5">
                    <p className="text-[11px] text-slate-500">{m.label}</p>
                    <p className="text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">{m.value}</p>
                  </div>
                ))}
              </div>
            </div>

            {previewFiling.notes && (
              <div className="pt-2">
                <p className="text-xs font-medium text-slate-500 mb-1">Submission Notes</p>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{previewFiling.notes}</p>
              </div>
            )}

            <div className="flex flex-wrap justify-between items-center gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <Button variant="secondary" onClick={() => handleExportSingle(previewFiling)} className="whitespace-nowrap shrink-0">
                <Download className="h-4 w-4" /> Export Summary CSV
              </Button>
              <div className="flex items-center gap-2">
                <Button variant="secondary" onClick={() => setPreviewFiling(null)}>Close</Button>
                {(previewFiling.status === 'DRAFT' || previewFiling.status === 'OVERDUE') && (
                  <Button onClick={() => statusMut.mutate({ id: previewFiling.id, status: 'SUBMITTED' })}>
                    <FileCheck2 className="h-4 w-4" /> Mark Submitted
                  </Button>
                )}
                {previewFiling.status === 'SUBMITTED' && (
                  <Button onClick={() => statusMut.mutate({ id: previewFiling.id, status: 'ACKNOWLEDGED' })}>
                    <FileCheck2 className="h-4 w-4" /> Mark Acknowledged
                  </Button>
                )}
              </div>
            </div>
          </div>
        </QuickModal>
      )}

      {/* New Filing Modal */}
      {newOpen && (
        <QuickModal title="Schedule Statutory Filing" onClose={() => setNewOpen(false)} size="md">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); createMut.mutate(); }}>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Category</label>
                <Select value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Frequency</label>
                <Select value={form.frequency} onChange={(e) => setForm((f) => ({ ...f, frequency: e.target.value }))}>
                  <option value="Annual">Annual</option>
                  <option value="Monthly">Monthly</option>
                  <option value="Quarterly">Quarterly</option>
                  <option value="Weekly">Weekly</option>
                </Select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Filing Title</label>
              <Input
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="e.g., Monthly Vital Events — Birth & Death Register"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Regulatory Authority</label>
              <Input
                required
                value={form.authority}
                onChange={(e) => setForm((f) => ({ ...f, authority: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Period</label>
                <Input required value={form.period} onChange={(e) => setForm((f) => ({ ...f, period: e.target.value }))} placeholder="Dec 2026" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Due Date</label>
                <Input type="date" required value={form.dueDate} onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Record Count</label>
                <Input type="number" min="0" value={form.recordCount} onChange={(e) => setForm((f) => ({ ...f, recordCount: e.target.value }))} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Prepared By</label>
              <Input value={form.preparedBy} onChange={(e) => setForm((f) => ({ ...f, preparedBy: e.target.value }))} placeholder="Medical Records Officer / RSO" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Notes</label>
              <Input value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} placeholder="Summary of records, vendor slips, or reconciliation notes..." />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setNewOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMut.isPending}>{createMut.isPending ? 'Saving...' : 'Schedule Filing'}</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
