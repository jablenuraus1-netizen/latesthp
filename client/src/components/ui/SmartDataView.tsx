import React, { useMemo, useState } from 'react';
import { Badge, Card } from './Primitives';
import { useLanguage } from '../../i18n/LanguageContext';
import { fmtCurrency, fmtDateOnly, fmtEnum, fmtNumber, isEnumLikeString, isRawCuid } from '../../lib/utils';

const MONEY_KEY_RE = /(price|cost|amount|budget|salary|fee|balance|revenue|allocated|spent|paid|dailyRate|unitPrice|netWorth|nbv)$/i;

function humanize(key: string): string {
  return key
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, (c) => c.toUpperCase());
}

function formatScalar(val: unknown, key?: string): string {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (typeof val === 'number') {
    if (key && MONEY_KEY_RE.test(key)) return fmtCurrency(val);
    return Number.isInteger(val) ? fmtNumber(val) : fmtNumber(val, 2);
  }
  if (typeof val === 'string') {
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(val) || /^\d{4}-\d{2}-\d{2}$/.test(val)) {
      return fmtDateOnly(val);
    }
    if (isRawCuid(val)) return '—';
    if (isEnumLikeString(val)) return fmtEnum(val);
    return val;
  }
  if (Array.isArray(val)) return `${val.length} item${val.length === 1 ? '' : 's'}`;
  return 'Details';
}

function statusTone(val: string): 'emerald' | 'blue' | 'amber' | 'rose' | 'neutral' {
  const u = val.toUpperCase();
  if (['ACTIVE', 'COMPLETED', 'APPROVED', 'PAID', 'ONLINE', 'SYNCED', 'READY', 'OK', 'NORMAL', 'LOW', 'AVAILABLE', 'VERIFIED', 'PASS', 'TRUE', 'YES'].includes(u)) return 'emerald';
  if (['PENDING', 'WAITING', 'SCHEDULED', 'PROCESSING', 'IN_PROGRESS', 'PARTIAL', 'MEDIUM', 'WARNING', 'DRAFT', 'OPEN', 'RESERVED'].includes(u)) return 'amber';
  if (['CRITICAL', 'HIGH', 'EXPIRED', 'FAILED', 'ERROR', 'OVERDUE', 'CANCELLED', 'REJECTED', 'DENIED', 'OFFLINE', 'FALSE', 'NO'].includes(u)) return 'rose';
  if (['INFO', 'OPD', 'IPD', 'TELEHEALTH'].includes(u)) return 'blue';
  return 'neutral';
}

function isStatusKey(key: string): boolean {
  return /status|state|severity|priority|risk|level|compatible|enabled|active|synced|online/i.test(key);
}

function DataTable({ title, rows }: { title: string; rows: Record<string, unknown>[] }) {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');

  const columns = useMemo(() => {
    const seen = new Set<string>();
    for (const r of rows.slice(0, 15)) {
      for (const k of Object.keys(r)) {
        if (k === 'id' || k === 'updatedAt' || k.endsWith('Id') && `${k.slice(0, -2)}Name` in r) continue;
        const v = r[k];
        if (v !== null && typeof v === 'object' && !Array.isArray(v)) continue;
        if (typeof v === 'string' && isRawCuid(v)) continue;
        seen.add(k);
        if (seen.size >= 8) break;
      }
      if (seen.size >= 8) break;
    }
    return Array.from(seen);
  }, [rows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => JSON.stringify(r).toLowerCase().includes(q));
  }, [rows, query]);

  return (
    <Card className="p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold text-slate-800">{t(humanize(title))}</h2>
          <Badge tone="blue">{filtered.length}</Badge>
        </div>
        {rows.length > 0 && (
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(`Filter ${humanize(title)}...`)}
            className="border border-slate-200 rounded-md px-3 py-1.5 text-sm w-56 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        )}
      </div>

      {filtered.length === 0 ? (
        <p className="text-sm text-slate-400 py-4 text-center">{t('No records found.')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-500 bg-slate-50">
                {columns.map((c) => (
                  <th key={c} className="px-3 py-2 font-medium whitespace-nowrap">
                    {t(humanize(c))}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((row, idx) => (
                <tr key={String(row.id ?? idx)} className="border-b border-slate-100 hover:bg-slate-50">
                  {columns.map((c) => {
                    const raw = row[c];
                    const text = formatScalar(raw, c);
                    return (
                      <td key={c} className="px-3 py-2 text-slate-700 max-w-xs truncate tabular-nums" title={text}>
                        {isStatusKey(c) && text !== '—' ? (
                          <Badge tone={statusTone(String(raw ?? text))}>{fmtEnum(text)}</Badge>
                        ) : (
                          text
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

export function SmartDataView({
  title,
  subtitle,
  data,
  isLoading,
  isError,
  onRefresh,
  badgeLabel = 'Live Data',
}: {
  title: string;
  subtitle: string;
  data: unknown;
  isLoading?: boolean;
  isError?: boolean;
  onRefresh?: () => void;
  badgeLabel?: string;
}) {
  const { t } = useLanguage();
  const { scalars, tables, nestedObjects, stringLists } = useMemo(() => {
    const scalars: Array<[string, unknown]> = [];
    const tables: Array<[string, Record<string, unknown>[]]> = [];
    const nestedObjects: Array<[string, Record<string, unknown>]> = [];
    const stringLists: Array<[string, string[]]> = [];

    if (Array.isArray(data)) {
      if (data.length > 0 && typeof data[0] === 'object' && data[0] !== null) {
        tables.push([title, data as Record<string, unknown>[]]);
      } else {
        stringLists.push([title, data.map((v) => formatScalar(v))]);
      }
      return { scalars, tables, nestedObjects, stringLists };
    }

    if (data && typeof data === 'object') {
      for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
        if (Array.isArray(v)) {
          if (v.length === 0 || (typeof v[0] === 'object' && v[0] !== null)) {
            tables.push([k, v as Record<string, unknown>[]]);
          } else {
            stringLists.push([k, v.map((x) => formatScalar(x))]);
          }
        } else if (v !== null && typeof v === 'object') {
          nestedObjects.push([k, v as Record<string, unknown>]);
        } else {
          scalars.push([k, v]);
        }
      }
    }
    return { scalars, tables, nestedObjects, stringLists };
  }, [data, title]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900">{t(title)}</h1>
            <Badge tone="blue">{badgeLabel}</Badge>
          </div>
          <p className="text-sm text-slate-500 mt-0.5">{t(subtitle)}</p>
        </div>
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            className="whitespace-nowrap shrink-0 px-3 py-1.5 text-sm font-medium rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700"
          >
            {t('Refresh')}
          </button>
        )}
      </div>

      {isLoading && (
        <Card className="p-6 text-sm text-slate-500">{t('Loading...')}</Card>
      )}

      {isError && (
        <Card className="p-6 flex flex-wrap items-center justify-between gap-3 text-sm text-rose-700 bg-rose-50/60 border-rose-200">
          <span>{t('Failed to load module data. Please try refreshing.')}</span>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              className="whitespace-nowrap shrink-0 px-3 py-1.5 text-xs font-medium rounded-md border border-rose-300 bg-white hover:bg-rose-50 text-rose-700"
            >
              {t('Retry')}
            </button>
          )}
        </Card>
      )}

      {!isLoading && !isError && scalars.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {scalars.map(([k, v]) => {
            const text = formatScalar(v, k);
            return (
              <Card key={k} className="p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{t(humanize(k))}</p>
                <div className="mt-1.5">
                  {isStatusKey(k) && text !== '—' ? (
                    <Badge tone={statusTone(String(v ?? text))}>{fmtEnum(text)}</Badge>
                  ) : (
                    <p className="text-xl font-bold text-slate-900 break-words tabular-nums">{t(text)}</p>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {!isLoading && !isError && nestedObjects.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {nestedObjects.map(([k, obj]) => (
            <Card key={k} className="p-4 space-y-2">
              <h2 className="text-base font-semibold text-slate-800">{t(humanize(k))}</h2>
              <div className="grid grid-cols-2 gap-2 text-sm">
                {Object.entries(obj).map(([subK, subV]) => {
                  const text = formatScalar(subV, subK);
                  return (
                    <div key={subK} className="bg-slate-50 rounded-md px-3 py-2">
                      <p className="text-xs text-slate-500">{t(humanize(subK))}</p>
                      <p className="font-medium text-slate-800 truncate tabular-nums" title={text}>{t(text)}</p>
                    </div>
                  );
                })}
              </div>
            </Card>
          ))}
        </div>
      )}

      {!isLoading && !isError && stringLists.map(([k, items]) => (
        <Card key={k} className="p-4 space-y-2">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-slate-800">{t(humanize(k))}</h2>
            <Badge tone="neutral">{items.length}</Badge>
          </div>
          <ul className="flex flex-wrap gap-2">
            {items.map((item, i) => (
              <li key={i} className="px-2.5 py-1 text-xs rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                {t(item)}
              </li>
            ))}
          </ul>
        </Card>
      ))}

      {!isLoading && !isError && tables.map(([k, rows]) => (
        <DataTable key={k} title={k} rows={rows} />
      ))}

      {!isLoading && !isError && scalars.length === 0 && tables.length === 0 && nestedObjects.length === 0 && stringLists.length === 0 && (
        <Card className="p-6 text-sm text-slate-400 text-center">{t('No data available for this module yet.')}</Card>
      )}
    </div>
  );
}
