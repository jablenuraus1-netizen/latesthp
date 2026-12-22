import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCheck,
  ExternalLink,
  Mail,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select, Skeleton } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { fmtDateTime } from '../../lib/utils';
import { useLanguage } from '../../i18n/LanguageContext';

const CATEGORIES = ['All', 'Critical Clinical', 'System', 'Billing', 'HR', 'Approvals'] as const;
const SEVERITIES = ['Critical', 'Warning', 'Info', 'Success'] as const;

const SEV_TONE: Record<string, 'rose' | 'amber' | 'blue' | 'emerald'> = {
  Critical: 'rose',
  Warning: 'amber',
  Info: 'blue',
  Success: 'emerald',
};

const CAT_TONE: Record<string, 'rose' | 'indigo' | 'emerald' | 'blue' | 'amber'> = {
  'Critical Clinical': 'rose',
  System: 'indigo',
  Billing: 'emerald',
  HR: 'blue',
  Approvals: 'amber',
};

function channelIcon(channel: string) {
  if (channel === 'Email') return Mail;
  if (channel === 'SMS') return MessageSquare;
  return Bell;
}

export function NotificationsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { t, tn, isBn } = useLanguage();
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('All');
  const [search, setSearch] = useState('');
  const [readFilter, setReadFilter] = useState<'ALL' | 'UNREAD' | 'READ'>('ALL');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ title: '', body: '', audience: 'ALL' });

  const { data, isLoading, isError, refetch } = useQuery<any>({
    queryKey: ['system-notifications'],
    queryFn: () => apiFetch('/system/notifications'),
  });

  const notifications: any[] = data?.notifications ?? [];
  const announcements: any[] = data?.announcements ?? [];
  const routingRules: any[] = data?.routingRules ?? [];
  const summary = data?.summary ?? {};

  const invalidate = () => qc.invalidateQueries({ queryKey: ['system-notifications'] });

  const readMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/system/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' }),
    onSuccess: () => {
      invalidate();
      toast.success(t('Notification marked as read.'));
    },
    onError: (e: any) => toast.error(e?.message || 'Unable to update notification'),
  });

  const bulkReadMut = useMutation({
    mutationFn: () => apiFetch('/system/notifications/read-all', {
      method: 'POST',
      body: JSON.stringify({ category }),
    }),
    onSuccess: (res: any) => {
      invalidate();
      toast.success(isBn ? `${tn(res?.updated ?? 0)}টি বিজ্ঞপ্তি নিশ্চিত করা হয়েছে।` : `${res?.updated ?? 0} notification(s) acknowledged.`);
    },
    onError: (e: any) => toast.error(e?.message || 'Bulk acknowledge failed'),
  });

  const routingMut = useMutation({
    mutationFn: (payload: { channel: string; severity: string; enabled: boolean }) =>
      apiFetch('/system/notifications/routing', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      invalidate();
      toast.success(t('Channel routing rule updated.'));
    },
    onError: (e: any) => toast.error(e?.message || 'Admin access required to modify routing'),
  });

  const postMut = useMutation({
    mutationFn: () => apiFetch('/system/announcements', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      invalidate();
      setOpen(false);
      setForm({ title: '', body: '', audience: 'ALL' });
      toast.success(t('Hospital announcement published.'));
    },
    onError: (e: any) => toast.error(e?.message || 'Unable to post announcement'),
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notifications.filter((n) => {
      if (category !== 'All' && n.category !== category) return false;
      if (readFilter === 'UNREAD' && n.isRead) return false;
      if (readFilter === 'READ' && !n.isRead) return false;
      if (!q) return true;
      return [n.title, n.body, n.category, n.moduleLabel, n.refCode]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [notifications, category, readFilter, search]);

  const unreadInTab = filtered.filter((n) => !n.isRead).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Notifications &amp; Alert Center</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Unified clinical, billing, HR, approval, and system alerts with channel routing policies and hospital announcements.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => refetch()} className="whitespace-nowrap shrink-0">
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
          <Button
            variant="secondary"
            disabled={bulkReadMut.isPending || unreadInTab === 0}
            onClick={() => bulkReadMut.mutate()}
            className="whitespace-nowrap shrink-0"
          >
            <CheckCheck className="h-4 w-4" /> {t(`Acknowledge All (${unreadInTab})`)}
          </Button>
          <Button onClick={() => setOpen(true)} className="whitespace-nowrap shrink-0">
            <Plus className="h-4 w-4" /> {t('Post Announcement')}
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">{t('Unread Alerts')}</p>
          {isLoading ? (
            <>
              <Skeleton className="h-8 w-12 mt-1" />
              <Skeleton className="h-3 w-20 mt-1.5" />
            </>
          ) : (
            <>
              <p className={`text-2xl font-bold tabular-nums mt-1 ${(summary.unread ?? 0) > 0 ? 'text-indigo-600' : 'text-emerald-600'}`}>
                {tn(summary.unread ?? 0)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{t(`${summary.total ?? 0} total logged`)}</p>
            </>
          )}
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">{t('Critical Clinical')}</p>
          {isLoading ? (
            <Skeleton className="h-8 w-12 mt-1" />
          ) : (
            <p className={`text-2xl font-bold tabular-nums mt-1 ${(summary.criticalUnread ?? 0) > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
              {tn(summary.criticalUnread ?? 0)}
            </p>
          )}
          <p className="text-xs text-slate-500 mt-0.5">{t('Unread urgent items')}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">{t('Pending Approvals')}</p>
          {isLoading ? (
            <Skeleton className="h-8 w-12 mt-1" />
          ) : (
            <p className={`text-2xl font-bold tabular-nums mt-1 ${(summary.approvalsPending ?? 0) > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
              {tn(summary.approvalsPending ?? 0)}
            </p>
          )}
          <p className="text-xs text-slate-500 mt-0.5">{t('Awaiting action')}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">{t('Routing Channels')}</p>
          {isLoading ? (
            <Skeleton className="h-8 w-12 mt-1" />
          ) : (
            <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">{tn(routingRules.length || 3)}</p>
          )}
          <p className="text-xs text-slate-500 mt-0.5">{t('In-App, Email & SMS')}</p>
        </Card>
        <Card className="p-4 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500">{t('Announcements')}</p>
          {isLoading ? (
            <Skeleton className="h-8 w-12 mt-1" />
          ) : (
            <p className="text-2xl font-bold tabular-nums text-emerald-600 mt-1">{tn(summary.announcementsCount ?? 0)}</p>
          )}
          <p className="text-xs text-slate-500 mt-0.5">{t('Active notices')}</p>
        </Card>
      </div>

      {/* Category Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
          {CATEGORIES.map((cat) => {
            const count = cat === 'All'
              ? notifications.filter((n) => !n.isRead).length
              : notifications.filter((n) => !n.isRead && n.category === cat).length;
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                  active ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <span>{t(cat)}</span>
                {count > 0 && (
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-semibold tabular-nums ${active ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-200 text-slate-700'}`}>
                    {tn(count)}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-52">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search alerts, module..."
              className="pl-8 py-1.5 text-xs"
            />
          </div>
          <Select value={readFilter} onChange={(e) => setReadFilter(e.target.value as any)} className="w-32 py-1.5 text-xs">
            <option value="ALL">All States</option>
            <option value="UNREAD">Unread Only</option>
            <option value="READ">Acknowledged</option>
          </Select>
        </div>
      </div>

      {isError ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-rose-600 mb-3">Unable to load notifications.</p>
          <Button variant="secondary" onClick={() => refetch()}>Retry</Button>
        </Card>
      ) : isLoading ? (
        <Card className="p-10 text-center text-sm text-slate-500">Loading alert feed...</Card>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          {/* Unified Alert Feed */}
          <Card className="xl:col-span-2 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                {isBn ? `সতর্কতা তালিকা (${tn(filtered.length)})` : `Alert Feed (${filtered.length})`}
              </h2>
              <span className="text-xs text-slate-500 tabular-nums">{t(`${unreadInTab} unread`)}</span>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[600px] overflow-y-auto">
              {filtered.length === 0 ? (
                <p className="p-8 text-center text-sm text-slate-500">No notifications match the selected tab or search.</p>
              ) : filtered.map((n) => (
                <div
                  key={n.id}
                  className={`p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 transition ${
                    n.isRead ? 'bg-white dark:bg-slate-900 opacity-85' : 'bg-indigo-50/40 dark:bg-indigo-950/20'
                  }`}
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={SEV_TONE[n.severity] ?? 'blue'}>{n.severity}</Badge>
                      <Badge tone={CAT_TONE[n.category] ?? 'indigo'}>{n.category}</Badge>
                      <span className="text-[11px] font-mono text-slate-400">{n.refCode}</span>
                      {!n.isRead && <span className="text-[10px] font-semibold uppercase tracking-wide text-indigo-600">Unread</span>}
                    </div>
                    <p className="font-semibold text-sm text-slate-900 dark:text-slate-100">{n.title}</p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{n.body}</p>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 tabular-nums pt-0.5">
                      <span>Module: <span className="font-medium text-slate-700 dark:text-slate-300">{n.moduleLabel}</span></span>
                      <span>{fmtDateTime(n.createdAt)}</span>
                    </div>
                  </div>
                  <div className="flex sm:flex-col items-center sm:items-end gap-1.5 shrink-0">
                    <Button
                      variant="secondary"
                      onClick={() => navigate(n.deepLink || '/')}
                      className="text-xs px-2.5 py-1 whitespace-nowrap shrink-0"
                    >
                      <ExternalLink className="h-3 w-3" /> Open Module
                    </Button>
                    {!n.isRead && (
                      <Button
                        variant="secondary"
                        disabled={readMut.isPending}
                        onClick={() => readMut.mutate(n.id)}
                        className="text-xs px-2.5 py-1 whitespace-nowrap shrink-0"
                      >
                        Mark Read
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* Right Column: Routing Rules + Announcements */}
          <div className="space-y-4">
            <Card className="p-4 space-y-3">
              <div>
                <h2 className="font-semibold text-sm text-slate-900 dark:text-slate-100">Channel Routing Rules</h2>
                <p className="text-xs text-slate-500">Alert severities that trigger each delivery channel.</p>
              </div>
              <div className="space-y-3">
                {routingRules.map((rule) => {
                  const Icon = channelIcon(rule.channel);
                  return (
                    <div key={rule.channel} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                      <div className="flex items-start gap-2">
                        <Icon className="h-4 w-4 text-indigo-600 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="font-semibold text-xs text-slate-900 dark:text-slate-100">{rule.channel}</p>
                          <p className="text-[11px] text-slate-500">{rule.description}</p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {SEVERITIES.map((sev) => {
                          const on = Boolean(rule.severities?.[sev]);
                          return (
                            <button
                              key={sev}
                              type="button"
                              disabled={routingMut.isPending}
                              onClick={() => routingMut.mutate({ channel: rule.channel, severity: sev, enabled: !on })}
                              className={`px-2 py-0.5 rounded text-[11px] font-medium border transition whitespace-nowrap shrink-0 ${
                                on
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300'
                                  : 'bg-slate-50 border-slate-200 text-slate-400 dark:bg-slate-800/50 dark:border-slate-700'
                              }`}
                            >
                              {on ? '✓ ' : ''}{t(sev)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>

            <Card className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-sm text-slate-900 dark:text-slate-100">{t(`Announcements (${announcements.length})`)}</h2>
              </div>
              <div className="space-y-2.5">
                {announcements.map((a) => (
                  <div key={a.id} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-xs text-slate-900 dark:text-slate-100">{a.title}</p>
                      <Badge tone="blue">{a.audienceLabel ?? a.audience}</Badge>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">{a.body}</p>
                    <p className="text-[10px] text-slate-400 tabular-nums">{fmtDateTime(a.createdAt)}</p>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* Post Announcement Modal */}
      {open && (
        <QuickModal title="Post Hospital Announcement" onClose={() => setOpen(false)} size="md">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); postMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Title</label>
              <Input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g., Updated Visiting Hours" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Target Audience</label>
              <Select value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })}>
                <option value="ALL">All Staff</option>
                <option value="DOCTORS">Doctors</option>
                <option value="NURSES">Nurses</option>
                <option value="ADMIN">Admins</option>
              </Select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Message</label>
              <textarea
                required
                rows={3}
                value={form.body}
                onChange={(e) => setForm({ ...form, body: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={postMut.isPending}>{postMut.isPending ? 'Posting...' : 'Publish Notice'}</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
