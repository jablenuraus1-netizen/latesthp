import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Eye, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select, Skeleton } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { downloadCsvFile, fmtDateTime } from '../../lib/utils';
import { useLanguage } from '../../i18n/LanguageContext';

const ACTION_TONE: Record<string, 'emerald' | 'blue' | 'rose' | 'indigo' | 'teal' | 'amber' | 'neutral'> = {
  CREATE: 'emerald',
  UPDATE: 'blue',
  DELETE: 'rose',
  LOGIN: 'neutral',
  LOGOUT: 'neutral',
  EXPORT: 'amber',
  MERGE: 'indigo',
  APPROVE: 'teal',
  VIEW_PHI: 'amber',
};

const ACTIONS = ['ALL', 'CREATE', 'UPDATE', 'DELETE', 'LOGIN', 'LOGOUT', 'EXPORT', 'MERGE', 'APPROVE'] as const;

const ACTION_DISPLAY: Record<string, string> = {
  ALL: 'All Actions',
  CREATE: 'Create',
  UPDATE: 'Update',
  DELETE: 'Delete',
  LOGIN: 'Login',
  LOGOUT: 'Logout',
  EXPORT: 'Export',
  MERGE: 'Merge',
  APPROVE: 'Approve',
};

function computeDiffKeys(before: Record<string, unknown> | null, after: Record<string, unknown> | null): string[] {
  const keys = new Set<string>([
    ...Object.keys(before ?? {}),
    ...Object.keys(after ?? {}),
  ]);
  return Array.from(keys);
}

function fmtVal(v: unknown): string {
  if (v === undefined || v === null) return '—';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

export function AuditPage() {
  const { t, tn, isBn } = useLanguage();
  const [actionFilter, setActionFilter] = useState('ALL');
  const [moduleFilter, setModuleFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [inspectLog, setInspectLog] = useState<any | null>(null);

  const { data, isLoading, isError, refetch } = useQuery<any>({
    queryKey: ['audit-logs'],
    queryFn: () => apiFetch('/system/audit'),
  });

  const logs: any[] = data?.logs ?? (Array.isArray(data) ? data : []);
  const summary = data?.summary ?? {};

  const modules = useMemo(() => Array.from(new Set(logs.map((l) => l.moduleLabel).filter(Boolean))).sort(), [logs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (actionFilter !== 'ALL' && l.action !== actionFilter) return false;
      if (moduleFilter !== 'ALL' && l.moduleLabel !== moduleFilter) return false;
      if (!q) return true;
      return [l.actorName, l.actorRole, l.actionLabel, l.moduleLabel, l.recordRef, l.ipAddress, l.deviceSummary]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [logs, actionFilter, moduleFilter, search]);

  const handleExport = () => {
    downloadCsvFile(
      'audit-logs.csv',
      ['Timestamp', 'Actor', 'Role', 'Action', 'Module', 'Record Ref', 'IP Address', 'Device'],
      filtered.map((l) => [fmtDateTime(l.createdAt), l.actorName, l.actorRole, l.actionLabel, l.moduleLabel, l.recordRef, l.ipAddress, l.deviceSummary]),
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Audit Logs &amp; Security Trail</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Tamper-evident record of clinical changes, logins, exports, merges, and approvals with field-level before/after diffs.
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
          <p className="text-xs font-medium text-slate-500">{t('Total Events')}</p>
          {isLoading ? <Skeleton className="h-8 w-12 mt-1" /> : <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">{tn(summary.total ?? logs.length)}</p>}
          <p className="text-xs text-slate-500 mt-0.5">{t('Recent window')}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">{t('Creates & Updates')}</p>
          {isLoading ? <Skeleton className="h-8 w-12 mt-1" /> : <p className="text-2xl font-bold tabular-nums text-blue-600 mt-1">{tn(summary.createsUpdates ?? 0)}</p>}
          <p className="text-xs text-slate-500 mt-0.5">{t('Record changes')}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">{t('Deletes & Merges')}</p>
          {isLoading ? (
            <Skeleton className="h-8 w-12 mt-1" />
          ) : (
            <p className={`text-2xl font-bold tabular-nums mt-1 ${(summary.deletesMerges ?? 0) > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
              {tn(summary.deletesMerges ?? 0)}
            </p>
          )}
          <p className="text-xs text-slate-500 mt-0.5">{t('Sensitive ops')}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">{t('Exports & Approvals')}</p>
          {isLoading ? <Skeleton className="h-8 w-12 mt-1" /> : <p className="text-2xl font-bold tabular-nums text-teal-600 mt-1">{tn(summary.exportsApprovals ?? 0)}</p>}
          <p className="text-xs text-slate-500 mt-0.5">{t('Governance trail')}</p>
        </Card>
        <Card className="p-4 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500">{t('Auth Events')}</p>
          {isLoading ? <Skeleton className="h-8 w-12 mt-1" /> : <p className="text-2xl font-bold tabular-nums text-indigo-600 mt-1">{tn(summary.authEvents ?? 0)}</p>}
          <p className="text-xs text-slate-500 mt-0.5">{t('Logins & logouts')}</p>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-60">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search actor, module, ref, IP..."
            className="pl-8 py-1.5 text-xs"
          />
        </div>
        <Select value={actionFilter} onChange={(e) => setActionFilter(e.target.value)} className="w-36 py-1.5 text-xs">
          {ACTIONS.map((a) => <option key={a} value={a}>{t(ACTION_DISPLAY[a])}</option>)}
        </Select>
        <Select value={moduleFilter} onChange={(e) => setModuleFilter(e.target.value)} className="w-44 py-1.5 text-xs">
          <option value="ALL">{t('All Modules')}</option>
          {modules.map((m) => <option key={m} value={m}>{t(m)}</option>)}
        </Select>
      </div>

      {isError ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-rose-600 mb-3">Unable to load audit logs.</p>
          <Button variant="secondary" onClick={() => refetch()}>Retry</Button>
        </Card>
      ) : isLoading ? (
        <Card className="p-10 text-center text-sm text-slate-500">Loading security trail...</Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs table-auto">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-[11px] text-slate-500 uppercase">
                <tr>
                  <th className="px-2.5 py-2.5 text-left font-medium whitespace-nowrap">Timestamp</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">Actor / Role</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">Action</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">Module / Ref</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">IP / Device</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">No audit events match your filters.</td>
                  </tr>
                ) : filtered.map((l) => (
                  <tr
                    key={l.id}
                    onClick={() => setInspectLog(l)}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 cursor-pointer"
                  >
                    <td className="px-2.5 py-2.5 whitespace-nowrap tabular-nums text-slate-600 dark:text-slate-300">
                      {fmtDateTime(l.createdAt)}
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{l.actorName}</p>
                      <p className="text-[11px] text-slate-500">{l.actorRole}</p>
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <Badge tone={ACTION_TONE[l.action] ?? 'neutral'}>{l.actionLabel}</Badge>
                    </td>
                    <td className="px-2.5 py-2.5 max-w-[190px]">
                      <p className="font-medium text-slate-800 dark:text-slate-200 truncate">{l.moduleLabel}</p>
                      <p className="text-[11px] font-mono text-slate-500 truncate">{l.recordRef}</p>
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <p className="tabular-nums text-slate-700 dark:text-slate-300">{l.ipAddress}</p>
                      <p className="text-[11px] text-slate-500">{l.deviceSummary}</p>
                    </td>
                    <td className="px-2.5 py-2.5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <Button
                        variant="secondary"
                        onClick={() => setInspectLog(l)}
                        className="text-xs px-2.5 py-1 whitespace-nowrap shrink-0"
                      >
                        <Eye className="h-3 w-3" /> {l.hasDiff ? 'View Diff' : 'Details'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Diff Inspector Modal */}
      {inspectLog && (
        <QuickModal title={`Audit Event — ${inspectLog.actionLabel} ${inspectLog.moduleLabel}`} onClose={() => setInspectLog(null)} size="lg">
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <p className="text-slate-500">Actor</p>
                <p className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{inspectLog.actorName}</p>
                <p className="text-[11px] text-slate-500">{inspectLog.actorRole}</p>
              </div>
              <div>
                <p className="text-slate-500">Action</p>
                <div className="mt-0.5"><Badge tone={ACTION_TONE[inspectLog.action] ?? 'neutral'}>{inspectLog.actionLabel}</Badge></div>
              </div>
              <div>
                <p className="text-slate-500">Record Ref</p>
                <p className="font-mono font-medium text-slate-900 dark:text-slate-100 mt-0.5">{inspectLog.recordRef}</p>
              </div>
              <div>
                <p className="text-slate-500">Origin</p>
                <p className="tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">{inspectLog.ipAddress}</p>
                <p className="text-[11px] text-slate-500">{inspectLog.deviceSummary}</p>
              </div>
            </div>

            {inspectLog.hasDiff ? (
              <div className="space-y-3">
                <p className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" /> Field Changes (Before vs. After)
                </p>
                <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                      <tr>
                        <th className="px-3 py-2 text-left font-medium">Field</th>
                        <th className="px-3 py-2 text-left font-medium">Before</th>
                        <th className="px-3 py-2 text-left font-medium">After</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {computeDiffKeys(inspectLog.beforeObj, inspectLog.afterObj).map((k) => {
                        const b = fmtVal(inspectLog.beforeObj?.[k]);
                        const a = fmtVal(inspectLog.afterObj?.[k]);
                        const changed = b !== a;
                        return (
                          <tr key={k} className={changed ? 'bg-amber-50/40 dark:bg-amber-950/15' : ''}>
                            <td className="px-3 py-2 font-mono font-medium text-slate-700 dark:text-slate-300">{k}</td>
                            <td className="px-3 py-2 text-rose-700 dark:text-rose-300">{b}</td>
                            <td className="px-3 py-2 text-emerald-700 dark:text-emerald-300 font-medium">{a}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 text-slate-600 dark:text-slate-300">
                {isBn
                  ? `তথ্যের কোনো পরিবর্তন ছাড়াই সেশন ইভেন্ট রেকর্ড করা হয়েছে (${fmtDateTime(inspectLog.createdAt)})।`
                  : `Session event recorded without field mutations (${fmtDateTime(inspectLog.createdAt)}).`}
              </div>
            )}

            <div className="flex justify-end pt-2">
              <Button variant="secondary" onClick={() => setInspectLog(null)}>Close</Button>
            </div>
          </div>
        </QuickModal>
      )}
    </div>
  );
}
