import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Download,
  Megaphone,
  Plus,
  RefreshCw,
  Search,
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
import { QuickModal } from '../../components/ui/QuickModal';
import { downloadCsvFile, fmtDateOnly } from '../../lib/utils';

const STATUS_TONE: Record<string, 'emerald' | 'blue' | 'amber' | 'neutral' | 'indigo'> = {
  Active: 'emerald',
  Scheduled: 'blue',
  Paused: 'amber',
  Draft: 'neutral',
  Completed: 'indigo',
};

const CHANNEL_TONE: Record<string, 'blue' | 'teal' | 'emerald' | 'indigo'> = {
  SMS: 'blue',
  Email: 'indigo',
  WhatsApp: 'emerald',
  Push: 'teal',
};

const LEAD_TONE: Record<string, 'blue' | 'amber' | 'indigo' | 'emerald' | 'neutral'> = {
  New: 'blue',
  Contacted: 'amber',
  Qualified: 'indigo',
  Enrolled: 'emerald',
  Closed: 'neutral',
};

const CATEGORIES = [
  'Annual Checkup Reminders',
  'Chronic Care Follow-ups',
  'Preventive Screening',
  'Vaccination Drives',
] as const;

export function CrmPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'campaigns' | 'leads'>('campaigns');
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [newOpen, setNewOpen] = useState(false);

  const [form, setForm] = useState({
    name: '',
    category: 'Vaccination Drives',
    channel: 'WhatsApp / SMS',
    segmentName: 'Adults 35+ · Active OPD',
    segmentSize: '1200',
    status: 'Scheduled',
    scheduledDate: '2027-01-10',
  });

  const { data, isLoading, isError, refetch } = useQuery<any>({
    queryKey: ['enterprise', 'crm'],
    queryFn: () => apiFetch('/enterprise/crm'),
  });

  const campaigns: any[] = data?.campaigns ?? [];
  const leads: any[] = data?.leads ?? [];
  const chartData: any[] = data?.chartData ?? [];
  const summary = data?.summary ?? {};

  const invalidate = () => qc.invalidateQueries({ queryKey: ['enterprise', 'crm'] });

  const createMut = useMutation({
    mutationFn: () => apiFetch('/enterprise/crm/campaigns', {
      method: 'POST',
      body: JSON.stringify({
        ...form,
        segmentSize: Number(form.segmentSize || 500),
      }),
    }),
    onSuccess: () => {
      invalidate();
      setNewOpen(false);
      setForm({
        name: '',
        category: 'Vaccination Drives',
        channel: 'WhatsApp / SMS',
        segmentName: 'Adults 35+ · Active OPD',
        segmentSize: '1200',
        status: 'Scheduled',
        scheduledDate: '2027-01-10',
      });
      toast.success('Outreach campaign created.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to create campaign'),
  });

  const campStatusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/enterprise/crm/campaigns/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      invalidate();
      toast.success('Campaign status updated.');
    },
    onError: (e: any) => toast.error(e?.message || 'Unable to update campaign'),
  });

  const leadStatusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/enterprise/crm/leads/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      invalidate();
      toast.success('Lead status updated.');
    },
    onError: (e: any) => toast.error(e?.message || 'Unable to update lead'),
  });

  const filteredCampaigns = useMemo(() => {
    const q = search.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (channelFilter !== 'ALL' && !(c.channels ?? []).includes(channelFilter)) return false;
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (!q) return true;
      return [c.campaignCode, c.name, c.category, c.segmentName, c.owner, c.channelLabel]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [campaigns, search, channelFilter, statusFilter]);

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (statusFilter !== 'ALL' && l.status !== statusFilter) return false;
      if (!q) return true;
      return [l.leadCode, l.name, l.phone, l.source, l.interest, l.campaignName, l.assignedTo]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [leads, search, statusFilter]);

  const handleExport = () => {
    downloadCsvFile(
      'crm-campaigns.csv',
      ['Ref', 'Campaign', 'Category', 'Channels', 'Audience Segment', 'Segment Size', 'Delivery %', 'Open %', 'Conversion %', 'Status'],
      filteredCampaigns.map((c) => [
        c.campaignCode,
        c.name,
        c.category,
        c.channelLabel,
        c.segmentName,
        c.segmentSize,
        c.deliveryRate,
        c.openRate,
        c.conversionRate,
        c.status,
      ]),
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">CRM &amp; Outreach Campaigns</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Patient outreach for vaccination drives, annual checkup reminders, and chronic care follow-ups across SMS, Email, WhatsApp, and Push.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => refetch()} className="whitespace-nowrap shrink-0">
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
          <Button variant="secondary" onClick={handleExport} className="whitespace-nowrap shrink-0">
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Button onClick={() => setNewOpen(true)} className="whitespace-nowrap shrink-0">
            <Plus className="h-4 w-4" /> New Campaign
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Active Campaigns</p>
          <p className="text-2xl font-bold tabular-nums text-emerald-600 mt-1">
            {summary.activeCampaigns ?? 0}/{summary.totalCampaigns ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{summary.qualifiedLeads ?? 0} qualified {summary.qualifiedLeads === 1 ? 'lead' : 'leads'}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Est. Audience Reach</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {(summary.totalReach ?? 0).toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            Simulated estimate{summary.totalPatientsCount != null ? ` (${summary.totalPatientsCount} registered)` : ''}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Avg Delivery Rate</p>
          <p className="text-2xl font-bold tabular-nums text-indigo-600 mt-1">{summary.avgDeliveryRate ?? 0}%</p>
          <p className="text-xs text-slate-500 mt-0.5">Launched campaigns</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Avg Open Rate</p>
          <p className="text-2xl font-bold tabular-nums text-blue-600 mt-1">{summary.avgOpenRate ?? 0}%</p>
          <p className="text-xs text-slate-500 mt-0.5">Read / engaged</p>
        </Card>
        <Card className="p-4 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500">Conversions</p>
          <p className="text-2xl font-bold tabular-nums text-emerald-600 mt-1">
            {(summary.totalConversions ?? 0).toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{summary.avgConversionRate ?? 0}% avg rate</p>
        </Card>
      </div>

      {/* Funnel Chart */}
      {!isLoading && !isError && chartData.length > 0 && (
        <Card className="p-5">
          <div className="mb-3">
            <h2 className="font-semibold text-slate-900 dark:text-slate-100">Campaign Engagement Rates (%)</h2>
            <p className="text-xs text-slate-500">Delivery, open, and booking conversion performance across outreach programs.</p>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 6, right: 16, left: -16, bottom: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="name"
                  interval={0}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  labelFormatter={(label) => String(label)}
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: 'none',
                    borderRadius: '8px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="delivery" name="Delivery %" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                <Bar dataKey="open" name="Open %" fill="#0284c7" radius={[4, 4, 0, 0]} />
                <Bar dataKey="conversion" name="Conversion %" fill="#059669" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      {/* Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => { setTab('campaigns'); setStatusFilter('ALL'); }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'campaigns' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Campaigns ({campaigns.length})
          </button>
          <button
            type="button"
            onClick={() => { setTab('leads'); setStatusFilter('ALL'); }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'leads' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Inquiry Leads ({leads.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-52">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tab === 'campaigns' ? 'Search campaign, segment...' : 'Search lead, interest...'}
              className="pl-8 py-1.5 text-xs"
            />
          </div>
          {tab === 'campaigns' && (
            <Select value={channelFilter} onChange={(e) => setChannelFilter(e.target.value)} className="w-36 py-1.5 text-xs">
              <option value="ALL">All Channels</option>
              <option value="Email">Email</option>
              <option value="Push">Push</option>
              <option value="SMS">SMS</option>
              <option value="WhatsApp">WhatsApp</option>
            </Select>
          )}
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-32 py-1.5 text-xs">
            <option value="ALL">All Statuses</option>
            {tab === 'campaigns' ? (
              <>
                <option value="Active">Active</option>
                <option value="Completed">Completed</option>
                <option value="Draft">Draft</option>
                <option value="Paused">Paused</option>
                <option value="Scheduled">Scheduled</option>
              </>
            ) : (
              <>
                <option value="Closed">Closed</option>
                <option value="Contacted">Contacted</option>
                <option value="Enrolled">Enrolled</option>
                <option value="New">New</option>
                <option value="Qualified">Qualified</option>
              </>
            )}
          </Select>
        </div>
      </div>

      {isError ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-rose-600 mb-3">Unable to load CRM &amp; campaigns data.</p>
          <Button variant="secondary" onClick={() => refetch()}>Retry</Button>
        </Card>
      ) : isLoading ? (
        <Card className="p-10 text-center text-sm text-slate-500">Loading campaigns &amp; leads...</Card>
      ) : tab === 'campaigns' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs table-auto">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-[11px] text-slate-500 uppercase">
                <tr>
                  <th className="px-2.5 py-2.5 text-left font-medium">Campaign</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">Channels</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">Audience Segment</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Delivery</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Open</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Conv.</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">Status</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Workflow</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredCampaigns.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-500">No campaigns match your filters.</td>
                  </tr>
                ) : filteredCampaigns.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-2.5 py-2.5 max-w-[230px]">
                      <div className="flex items-start gap-2">
                        <Megaphone className="h-3.5 w-3.5 text-indigo-500 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">{c.name}</p>
                          <p className="text-[11px] text-slate-500 truncate">{c.category}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <div className="flex flex-wrap gap-1">
                        {(c.channels ?? []).map((ch: string) => (
                          <Badge key={ch} tone={CHANNEL_TONE[ch] ?? 'blue'}>{ch}</Badge>
                        ))}
                      </div>
                    </td>
                    <td className="px-2.5 py-2.5 max-w-[175px]">
                      <p className="text-slate-800 dark:text-slate-200 truncate">{c.segmentName}</p>
                      <p className="text-[11px] text-slate-500 tabular-nums">{c.segmentSize.toLocaleString()} patients · {fmtDateOnly(c.scheduledDate)}</p>
                    </td>
                    <td className="px-2.5 py-2.5 text-right whitespace-nowrap tabular-nums font-medium text-slate-800 dark:text-slate-200">
                      {c.deliveryRate > 0 ? `${c.deliveryRate}%` : '—'}
                    </td>
                    <td className="px-2.5 py-2.5 text-right whitespace-nowrap tabular-nums font-medium text-blue-600">
                      {c.openRate > 0 ? `${c.openRate}%` : '—'}
                    </td>
                    <td className="px-2.5 py-2.5 text-right whitespace-nowrap tabular-nums font-semibold text-emerald-600">
                      {c.conversionRate > 0 ? `${c.conversionRate}%` : '—'}
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <Badge tone={STATUS_TONE[c.status] ?? 'neutral'}>{c.status}</Badge>
                    </td>
                    <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
                      <Select
                        value={c.status}
                        disabled={campStatusMut.isPending}
                        onChange={(e) => campStatusMut.mutate({ id: c.id, status: e.target.value })}
                        className="w-28 py-1 text-xs ml-auto"
                      >
                        <option value="Active">Active</option>
                        <option value="Completed">Completed</option>
                        <option value="Draft">Draft</option>
                        <option value="Paused">Paused</option>
                        <option value="Scheduled">Scheduled</option>
                      </Select>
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
            <table className="w-full text-xs table-auto">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-[11px] text-slate-500 uppercase">
                <tr>
                  <th className="px-2.5 py-2.5 text-left font-medium">Lead</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">Interest / Campaign</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">Source</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">Owner</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">Status</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Stage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredLeads.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">No inquiry leads match your filters.</td>
                  </tr>
                ) : filteredLeads.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{l.name}</p>
                      <p className="text-[11px] text-slate-500 tabular-nums">{l.phone}</p>
                    </td>
                    <td className="px-2.5 py-2.5 max-w-[230px]">
                      <p className="text-slate-800 dark:text-slate-200 truncate">{l.interest}</p>
                      <p className="text-[11px] text-slate-500 truncate">{l.campaignName}</p>
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <Badge tone="neutral">{l.source}</Badge>
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap text-slate-700 dark:text-slate-300">{l.assignedTo}</td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <Badge tone={LEAD_TONE[l.status] ?? 'blue'}>{l.status}</Badge>
                    </td>
                    <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
                      <Select
                        value={l.status}
                        disabled={leadStatusMut.isPending}
                        onChange={(e) => leadStatusMut.mutate({ id: l.id, status: e.target.value })}
                        className="w-28 py-1 text-xs ml-auto"
                      >
                        <option value="Closed">Closed</option>
                        <option value="Contacted">Contacted</option>
                        <option value="Enrolled">Enrolled</option>
                        <option value="New">New</option>
                        <option value="Qualified">Qualified</option>
                      </Select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* New Campaign Modal */}
      {newOpen && (
        <QuickModal title="Launch Outreach Campaign" onClose={() => setNewOpen(false)} size="md">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); createMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Campaign Name</label>
              <Input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g., Spring Pediatric Vaccination Drive" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Category</label>
                <Select value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Channels</label>
                <Select value={form.channel} onChange={(e) => setForm((f) => ({ ...f, channel: e.target.value }))}>
                  <option value="Email / Push">Email &amp; Push</option>
                  <option value="SMS / Email">SMS &amp; Email</option>
                  <option value="SMS">SMS Only</option>
                  <option value="WhatsApp / SMS">WhatsApp &amp; SMS</option>
                  <option value="WhatsApp / Email / Push">WhatsApp, Email &amp; Push</option>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Audience Segment</label>
                <Input value={form.segmentName} onChange={(e) => setForm((f) => ({ ...f, segmentName: e.target.value }))} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Segment Size</label>
                <Input type="number" min="1" value={form.segmentSize} onChange={(e) => setForm((f) => ({ ...f, segmentSize: e.target.value }))} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Initial Status</label>
                <Select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}>
                  <option value="Active">Active</option>
                  <option value="Draft">Draft</option>
                  <option value="Scheduled">Scheduled</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Launch Date</label>
                <Input type="date" value={form.scheduledDate} onChange={(e) => setForm((f) => ({ ...f, scheduledDate: e.target.value }))} />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setNewOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMut.isPending}>{createMut.isPending ? 'Saving...' : 'Create Campaign'}</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
