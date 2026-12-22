import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Download,
  RefreshCw,
  Search,
  Smartphone,
  Tablet,
  Wifi,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { downloadCsvFile, fmtDateTime, sortByNameAsc } from '../../lib/utils';

const STATUS_TONE: Record<string, 'emerald' | 'amber' | 'rose'> = {
  Operational: 'emerald',
  Degraded: 'amber',
  Maintenance: 'rose',
};

const CHANNEL_TONE: Record<string, 'indigo' | 'amber' | 'blue'> = {
  Production: 'indigo',
  Canary: 'amber',
  Beta: 'blue',
};

function appIcon(id: string) {
  if (id === 'pwa-doctor') return Tablet;
  if (id === 'pwa-nurse') return Wifi;
  return Smartphone;
}

export function MobilePwaPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [scopeFilter, setScopeFilter] = useState('ALL');

  const { data, isLoading, isError, refetch } = useQuery<any>({
    queryKey: ['enterprise', 'mobile-pwa'],
    queryFn: () => apiFetch('/enterprise/mobile-pwa'),
  });

  const apps: any[] = data?.apps ?? [];
  const flags: any[] = data?.flags ?? [];
  const summary = data?.summary ?? {};

  const invalidate = () => qc.invalidateQueries({ queryKey: ['enterprise', 'mobile-pwa'] });

  const flagMut = useMutation({
    mutationFn: ({ key, enabled }: { key: string; enabled: boolean }) =>
      apiFetch(`/enterprise/mobile-pwa/flags/${encodeURIComponent(key)}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      }),
    onSuccess: (res: any) => {
      invalidate();
      toast.success(`${res?.label ?? 'Feature flag'} ${res?.enabled ? 'enabled' : 'disabled'}.`);
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to update feature flag'),
  });

  const appMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, string> }) =>
      apiFetch(`/enterprise/mobile-pwa/apps/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: (res: any) => {
      invalidate();
      toast.success(`${res?.name ?? 'Portal'} configuration updated.`);
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to update portal settings'),
  });

  const scopes = useMemo(() => {
    const set = new Set<string>(['All Apps']);
    flags.forEach((f) => set.add(f.appScope));
    return sortByNameAsc(Array.from(set), (s) => s);
  }, [flags]);

  const filteredFlags = useMemo(() => {
    const q = search.trim().toLowerCase();
    return flags.filter((f) => {
      if (scopeFilter !== 'ALL' && f.appScope !== scopeFilter) return false;
      if (!q) return true;
      return [f.label, f.description, f.appScope].join(' ').toLowerCase().includes(q);
    });
  }, [flags, search, scopeFilter]);

  const handleExport = () => {
    downloadCsvFile(
      'mobile-pwa-status.csv',
      ['Portal', 'Audience', 'Version', 'Build', 'Channel', 'Status', 'Active Devices', 'Offline Cache %', 'Push Sent 24h', 'Push Delivered 24h', 'Last Sync'],
      apps.map((a) => [
        a.name,
        a.audience,
        a.version,
        a.buildNumber,
        a.releaseChannel,
        a.status,
        a.activeDevices,
        a.offlineCachePct,
        a.pushSent24h,
        a.pushDelivered24h,
        fmtDateTime(a.lastSyncAt),
      ]),
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Mobile Apps &amp; PWA</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Patient &amp; clinician portal health, release channels, offline-cache readiness, push notification delivery, and feature flags.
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

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Operational Portals</p>
          <p className="text-2xl font-bold tabular-nums text-emerald-600 mt-1">
            {summary.operationalApps ?? 0}/{summary.totalApps ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">All clients monitored</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Active Devices</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {(summary.totalDevices ?? 0).toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Last 24 hours</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Offline Cache Ready</p>
          <p className="text-2xl font-bold tabular-nums text-indigo-600 mt-1">
            {summary.avgOfflineCachePct ?? 0}%
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Avg service-worker fill</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Push Delivery Rate</p>
          <p className="text-2xl font-bold tabular-nums text-emerald-600 mt-1">
            {summary.pushDeliveryRate ?? 0}%
          </p>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {(summary.pushDelivered24h ?? 0).toLocaleString()} / {(summary.pushSent24h ?? 0).toLocaleString()} sent
          </p>
        </Card>
        <Card className="p-4 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500">Active Feature Flags</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {summary.enabledFlags ?? 0}/{summary.totalFlags ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{summary.pushFailed24h ?? 0} push retries</p>
        </Card>
      </div>

      {isError ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-rose-600 mb-3">Unable to load mobile portal metrics.</p>
          <Button variant="secondary" onClick={() => refetch()}>Retry</Button>
        </Card>
      ) : isLoading ? (
        <Card className="p-10 text-center text-sm text-slate-500">Loading portal telemetry...</Card>
      ) : (
        <>
          {/* Portal Status Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {apps.map((app) => {
              const Icon = appIcon(app.id);
              const rate = app.pushSent24h > 0
                ? Math.round((app.pushDelivered24h / app.pushSent24h) * 1000) / 10
                : 100;
              return (
                <Card key={app.id} className="p-5 flex flex-col gap-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 shrink-0">
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <h2 className="font-semibold text-slate-900 dark:text-slate-100 truncate">{app.name}</h2>
                        <p className="text-xs text-slate-500 truncate">{app.audience}</p>
                        <p className="text-[11px] text-slate-400 mt-0.5 truncate">{app.platform}</p>
                      </div>
                    </div>
                    <Badge tone={STATUS_TONE[app.status] ?? 'emerald'}>{app.status}</Badge>
                  </div>

                  {/* Version & Channel Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <div className="flex items-center gap-1.5">
                      <Badge tone="neutral">{app.version}</Badge>
                      <span className="text-slate-500 tabular-nums">Build {app.buildNumber}</span>
                    </div>
                    <Badge tone={CHANNEL_TONE[app.releaseChannel] ?? 'blue'}>{app.releaseChannel}</Badge>
                  </div>

                  {/* Offline Cache Readiness */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-600 dark:text-slate-300 font-medium">Offline Cache Readiness</span>
                      <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">{app.offlineCachePct}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-indigo-600 transition-all"
                        style={{ width: `${Math.min(100, Math.max(0, app.offlineCachePct))}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {app.cachedRecords} · Sync: <span className="font-medium text-slate-700 dark:text-slate-300">{app.offlineSync}</span>
                    </p>
                  </div>

                  {/* Push Delivery & Device Stats */}
                  <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <div>
                      <p className="text-slate-500">Active Devices</p>
                      <p className="text-base font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                        {app.activeDevices.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500 inline-flex items-center gap-1">
                        <Bell className="h-3 w-3" /> Push Delivered
                      </p>
                      <p className="text-base font-bold tabular-nums text-emerald-600 mt-0.5">{rate}%</p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {app.pushDelivered24h}/{app.pushSent24h} · {app.pushFailed24h} failed
                      </p>
                    </div>
                  </div>

                  {/* Release Channel & Status Controls */}
                  <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Release Channel</label>
                      <Select
                        value={app.releaseChannel}
                        disabled={appMut.isPending}
                        onChange={(e) => appMut.mutate({ id: app.id, payload: { releaseChannel: e.target.value } })}
                        className="py-1 text-xs"
                      >
                        <option value="Beta">Beta</option>
                        <option value="Canary">Canary</option>
                        <option value="Production">Production</option>
                      </Select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Portal Status</label>
                      <Select
                        value={app.status}
                        disabled={appMut.isPending}
                        onChange={(e) => appMut.mutate({ id: app.id, payload: { status: e.target.value } })}
                        className="py-1 text-xs"
                      >
                        <option value="Degraded">Degraded</option>
                        <option value="Maintenance">Maintenance</option>
                        <option value="Operational">Operational</option>
                      </Select>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-400 tabular-nums">
                    Last sync: {fmtDateTime(app.lastSyncAt)}
                  </p>
                </Card>
              );
            })}
          </div>

          {/* Release & Feature Flags */}
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold text-slate-900 dark:text-slate-100">Release &amp; Feature Flags</h2>
                <p className="text-xs text-slate-500">Toggle client capabilities immediately without redeploying mobile builds.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-52">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search flags..."
                    className="pl-8 py-1.5 text-xs"
                  />
                </div>
                <Select value={scopeFilter} onChange={(e) => setScopeFilter(e.target.value)} className="w-44 py-1.5 text-xs">
                  <option value="ALL">All Portals</option>
                  {scopes.map((s) => <option key={s} value={s}>{s}</option>)}
                </Select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm table-auto">
                <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-medium">Capability</th>
                    <th className="px-3 py-2.5 text-left font-medium">Portal Scope</th>
                    <th className="px-3 py-2.5 text-left font-medium">Updated</th>
                    <th className="px-3 py-2.5 text-left font-medium">State</th>
                    <th className="px-4 py-2.5 text-right font-medium">Toggle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredFlags.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">No feature flags match your filter.</td>
                    </tr>
                  ) : filteredFlags.map((flag) => (
                    <tr key={flag.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{flag.label}</p>
                        <p className="text-xs text-slate-500">{flag.description}</p>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-xs text-slate-700 dark:text-slate-300">
                        {flag.appScope}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-xs text-slate-500 tabular-nums">
                        {fmtDateTime(flag.updatedAt)}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <Badge tone={flag.enabled ? 'emerald' : 'neutral'}>{flag.enabled ? 'Enabled' : 'Disabled'}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <Button
                          variant="secondary"
                          disabled={flagMut.isPending}
                          onClick={() => flagMut.mutate({ key: flag.key, enabled: !flag.enabled })}
                          className="text-xs px-2.5 py-1 whitespace-nowrap shrink-0"
                        >
                          {flag.enabled ? 'Disable' : 'Enable'}
                        </Button>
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
