import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpDown, Eye, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch, downloadAuthedFile } from '../../lib/api';
import { useLanguage } from '../../i18n/LanguageContext';
import { fmtCurrency, fmtDateOnly, fmtEnum, fmtNumber, isEnumLikeString, isRawCuid } from '../../lib/utils';
import { Badge, Button, Card, Input, Select } from './Primitives';
import { Avatar } from './Avatar';
import { PhotoUploader, UploadCategory } from './PhotoUploader';

export interface FieldDef {
  name: string;
  label: string;
  type?: 'text' | 'number' | 'date' | 'select' | 'checkbox' | 'textarea' | 'photo';
  category?: UploadCategory;
  options?: string[];
  required?: boolean;
  defaultValue?: string | number | boolean;
}

export interface CrudResourceConfig {
  key: string;
  label: string;
  fields: FieldDef[];
  pdfAction?: { path: (id: string) => string; filename: (id: string) => string; label: string };
}

function singularize(label: string): string {
  const trimmed = label.trim();
  if (trimmed.endsWith('Entries')) return trimmed.slice(0, -7) + 'Entry';
  if (trimmed.endsWith('ies')) return trimmed.slice(0, -3) + 'y';
  if (/(?:ches|shes|xes|zes|sses|statuses|buses|aliases|campuses)$/i.test(trimmed)) return trimmed.slice(0, -2);
  if (trimmed.endsWith('s') && !trimmed.endsWith('ss')) return trimmed.slice(0, -1);
  return trimmed;
}

const STATUS_FIELD_RE = /^(status|zone|priority|severity|screening|result|studyType|component|bloodGroup|compatible|passed|indicatorOk)$/i;

function badgeToneFor(val: string): 'emerald' | 'rose' | 'amber' | 'blue' | 'indigo' | 'teal' | 'neutral' {
  const u = val.toUpperCase();
  if (['ACTIVE', 'COMPLETED', 'PASSED', 'AVAILABLE', 'STERILE', 'OPERATIONAL', 'NEGATIVE', 'NORMAL', 'YES', 'COMPATIBLE', 'TRUE', 'HEALTHY'].includes(u)) return 'emerald';
  if (['POSITIVE', 'CRITICAL', 'HIGH', 'EXPIRED', 'INCOMPATIBLE', 'DIRTY', 'FAILED', 'FALSE', 'NO', 'CANCELLED', 'RETIRED', 'HOLD', 'OVERDUE'].includes(u)) return 'rose';
  if (['PENDING', 'WARNING', 'MAINTENANCE', 'IN_PROGRESS', 'IN_USE', 'RESERVED', 'MODERATE', 'SCHEDULED'].includes(u)) return 'amber';
  if (['ECG', 'ECHO', 'PRBC', 'FFP', 'PLATELET'].includes(u)) return 'blue';
  return 'indigo';
}

function isIsoDateString(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?Z?)?$/.test(val);
}

function CrudSection({ config }: { config: CrudResourceConfig }) {
  const qc = useQueryClient();
  const { t, tn } = useLanguage();
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<string>('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const [detailRow, setDetailRow] = useState<Record<string, unknown> | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, string | boolean>>({});
  const [patientFilter, setPatientFilter] = useState('');

  const hasPatientField = config.fields.some((f) => f.name === 'patientId');
  const hasPregField = config.fields.some((f) => f.name === 'pregnancyRecordId');
  const hasUnitField = config.fields.some((f) => f.name === 'unitId');

  const MONEY_FIELD_RE = /(price|cost|amount|budget|salary|fee|balance|revenue|allocated|spent|paid|dailyRate|unitPrice|discount|tax)$/i;

  const { data: rows = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['crud', config.key],
    queryFn: () => apiFetch<Record<string, unknown>[]>(`/crud/${config.key}`),
  });

  const { data: patients = [] } = useQuery<any[]>({
    queryKey: ['patients-picker'],
    enabled: hasPatientField,
    queryFn: async () => {
      const r = await apiFetch<any>('/patients?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const { data: pregRows = [] } = useQuery<any[]>({
    queryKey: ['crud', 'pregnancyRecords'],
    enabled: hasPregField,
    queryFn: () => apiFetch<any[]>('/crud/pregnancyRecords'),
  });

  const { data: unitRows = [] } = useQuery<any[]>({
    queryKey: ['crud', 'bloodUnits'],
    enabled: hasUnitField,
    queryFn: () => apiFetch<any[]>('/crud/bloodUnits'),
  });

  const singularLabel = singularize(config.label);

  const openCreate = () => {
    const initial: Record<string, string | boolean> = {};
    config.fields.forEach((f) => {
      if (f.type === 'checkbox') initial[f.name] = Boolean(f.defaultValue ?? false);
      else initial[f.name] = f.defaultValue !== undefined ? String(f.defaultValue) : '';
    });
    setEditing(null);
    setForm(initial);
    setPatientFilter('');
    setModalOpen(true);
  };

  const openEdit = (row: Record<string, unknown>) => {
    const initial: Record<string, string | boolean> = {};
    config.fields.forEach((f) => {
      const val = row[f.name];
      if (f.type === 'checkbox') initial[f.name] = Boolean(val);
      else if (f.type === 'date' && typeof val === 'string') initial[f.name] = val.slice(0, 10);
      else initial[f.name] = val !== null && val !== undefined ? String(val) : '';
    });
    setEditing(row);
    setForm(initial);
    setPatientFilter('');
    setModalOpen(true);
  };

  const saveMut = useMutation({
    mutationFn: () => {
      const path = editing ? `/crud/${config.key}/${String(editing.id)}` : `/crud/${config.key}`;
      const method = editing ? 'PATCH' : 'POST';
      const payload: Record<string, unknown> = { ...form };
      config.fields.forEach((f) => {
        if (f.type === 'photo' && payload[f.name] === '') {
          payload[f.name] = editing ? null : undefined;
        }
      });
      return apiFetch(path, { method, body: JSON.stringify(payload) });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['crud', config.key] });
      toast.success(editing ? `${singularLabel} updated` : `${singularLabel} created`);
      setModalOpen(false);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/crud/${config.key}/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['crud', config.key] });
      setDeleteId(null);
      toast.success(`${singularLabel} deleted`);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = !q ? [...rows] : rows.filter((r) => JSON.stringify(r).toLowerCase().includes(q));
    if (sortKey) {
      list.sort((a, b) => {
        const av = String(a[sortKey] ?? '');
        const bv = String(b[sortKey] ?? '');
        const cmp = av.localeCompare(bv, undefined, { numeric: true });
        return sortDir === 'asc' ? cmp : -cmp;
      });
    }
    return list;
  }, [rows, search, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const toggleSort = (key: string) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(key); setSortDir('asc'); }
  };

  const cols = config.fields.slice(0, 6);

  const filteredPatients = useMemo(() => {
    const q = patientFilter.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter((p) => `${p.firstName} ${p.lastName} ${p.patientCode}`.toLowerCase().includes(q));
  }, [patients, patientFilter]);

  const renderCell = (row: Record<string, unknown>, c: FieldDef) => {
    const val = row[c.name];
    if (c.name === 'patientId' && row.patientName) {
      return (
        <div>
          <div className="font-medium text-slate-900 dark:text-slate-100">{String(row.patientName)}</div>
          <div className="text-[11px] font-mono text-slate-500">{String(row.patientMeta ?? row.patientCode ?? '')}</div>
        </div>
      );
    }
    if (c.name === 'pregnancyRecordId' && row.patientName) {
      return (
        <div>
          <div className="font-medium text-slate-900 dark:text-slate-100">{String(row.patientName)}</div>
          <div className="text-[11px] font-mono text-slate-500">{String(row.patientCode ?? '')}</div>
        </div>
      );
    }
    if (c.name === 'unitId' && row.unitLabel) {
      return <span className="font-mono text-xs">{String(row.unitLabel)}</span>;
    }
    if (c.type === 'photo') {
      return (
        <Avatar
          src={val ? String(val) : null}
          name={String(row.visitorName ?? row.name ?? 'Photo')}
          size="sm"
          shape="rounded"
        />
      );
    }
    if (typeof val === 'boolean') {
      return <Badge tone={val ? 'emerald' : 'rose'}>{val ? 'Yes' : 'No'}</Badge>;
    }
    if (isIsoDateString(val)) {
      return <span className="whitespace-nowrap">{fmtDateOnly(val)}</span>;
    }
    if (typeof val === 'number' && c.name === 'fio2') {
      const r = Math.round(val * 100) / 100;
      return <span className="font-mono">{r} ({Math.round(r * 100)}%)</span>;
    }
    if (STATUS_FIELD_RE.test(c.name) && val !== null && val !== undefined && val !== '') {
      const s = String(val);
      return <Badge tone={badgeToneFor(s)}>{fmtEnum(s)}</Badge>;
    }
    if (typeof val === 'number' && MONEY_FIELD_RE.test(c.name)) {
      return <span className="tabular-nums whitespace-nowrap">{fmtCurrency(val)}</span>;
    }
    if (typeof val === 'string' && isRawCuid(val)) {
      return <span className="text-slate-400">—</span>;
    }
    if (typeof val === 'string' && isEnumLikeString(val)) {
      return <Badge tone={badgeToneFor(val)}>{fmtEnum(val)}</Badge>;
    }
    const text = val !== null && val !== undefined && val !== '' ? String(val) : '—';
    return (
      <div className="max-w-[260px] break-words whitespace-normal" title={text}>
        {text}
      </div>
    );
  };

  return (
    <Card className="p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="font-semibold text-slate-900 dark:text-slate-100">{t(config.label)}</h2>
          <Badge tone="emerald">{filtered.length}</Badge>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <Input
              placeholder={t('Search records...')}
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              className="pl-8 py-1.5 w-48 text-xs"
            />
          </div>
          <Button onClick={openCreate} className="py-1.5 px-3 text-xs">
            <Plus className="h-3.5 w-3.5" /> {t(`Add ${singularLabel}`)}
          </Button>
        </div>
      </div>

      {isLoading ? (
        <p className="text-xs text-slate-500 py-4">{t('Loading...')}</p>
      ) : isError ? (
        <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/30 p-4 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-300">
          <span>{t('Failed to load module data. Please try refreshing.')}</span>
          <Button variant="secondary" className="py-1 px-2.5 text-xs" onClick={() => refetch()}>{t('Retry')}</Button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-500">
          {t('No records found.')}
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-left text-slate-500 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 uppercase">
                <tr>
                  {cols.map((c) => (
                    <th key={c.name} className="py-2 px-2.5 cursor-pointer whitespace-nowrap" onClick={() => toggleSort(c.name)}>
                      {t(c.label.replace(/\s*ID$/, ''))} <ArrowUpDown className="h-3 w-3 inline opacity-60" />
                    </th>
                  ))}
                  <th className="py-2 px-2.5 text-right whitespace-nowrap">{t('Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {paged.map((row) => {
                  const id = String(row.id ?? '');
                  return (
                    <tr key={id} className="border-b border-slate-100 dark:border-slate-800/60 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 align-top">
                      {cols.map((c) => (
                        <td key={c.name} className="py-2.5 px-2.5">{renderCell(row, c)}</td>
                      ))}
                      <td className="py-2 px-2.5 text-right whitespace-nowrap space-x-1">
                        <Button variant="ghost" className="py-1 px-1.5" onClick={() => setDetailRow(row)} title="View details">
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                        {config.pdfAction && (
                          <Button
                            variant="secondary"
                            className="py-0.5 px-2 text-[11px]"
                            onClick={() => downloadAuthedFile(config.pdfAction!.path(id), config.pdfAction!.filename(id))}
                          >
                            {config.pdfAction.label}
                          </Button>
                        )}
                        <Button variant="ghost" className="py-1 px-1.5" onClick={() => openEdit(row)} title="Edit">
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          className="py-1 px-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          onClick={() => setDeleteId(id)}
                          title="Delete"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-xs text-slate-500">
              <span className="tabular-nums">{t(`Showing ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, filtered.length)} of ${filtered.length}`)}</span>
              <div className="flex gap-1.5">
                <Button variant="secondary" className="py-1 px-2.5 text-xs" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>{t('Prev')}</Button>
                <span className="px-2 py-1 tabular-nums">{t(`Page ${page} / ${totalPages}`)}</span>
                <Button variant="secondary" className="py-1 px-2.5 text-xs" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>{t('Next')}</Button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Detail Drawer / Modal */}
      {detailRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-lg max-h-[85vh] overflow-y-auto p-6 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-base font-bold">{t(`${singularLabel} Details`)}</h3>
              <Button variant="ghost" className="p-1" onClick={() => setDetailRow(null)}><X className="h-4 w-4" /></Button>
            </div>
            <div className="space-y-2.5 text-xs">
              {Boolean(detailRow.patientName) && (
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3">
                  <div className="text-slate-500">{t('Patient')}</div>
                  <div className="font-semibold text-sm">{String(detailRow.patientName)} <span className="font-mono text-xs text-slate-500">({String(detailRow.patientMeta ?? detailRow.patientCode ?? '')})</span></div>
                </div>
              )}
              {config.fields.filter((f) => f.name !== 'patientId').map((f) => {
                const v = detailRow[f.name];
                return (
                  <div key={f.name} className="border-b border-slate-100 dark:border-slate-800 pb-2">
                    <div className="text-slate-500 mb-0.5">{t(f.label)}</div>
                    {f.type === 'photo' ? (
                      v ? (
                        <img
                          src={String(v)}
                          alt={f.label}
                          referrerPolicy="no-referrer"
                          className="mt-1 max-h-48 rounded-lg border border-slate-200 dark:border-slate-700 object-contain bg-slate-50 dark:bg-slate-950"
                        />
                      ) : (
                        <div className="text-sm text-slate-400">{t('No photo uploaded')}</div>
                      )
                    ) : (
                      <div className="text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap tabular-nums">
                        {typeof v === 'boolean'
                          ? t(v ? 'Yes' : 'No')
                          : isIsoDateString(v)
                            ? fmtDateOnly(v)
                            : typeof v === 'number' && MONEY_FIELD_RE.test(f.name)
                              ? fmtCurrency(v)
                              : typeof v === 'number'
                                ? fmtNumber(v)
                                : typeof v === 'string' && isRawCuid(v)
                                  ? '—'
                                  : typeof v === 'string' && isEnumLikeString(v)
                                    ? fmtEnum(v)
                                    : String(v ?? '—')}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="flex justify-end pt-2">
              <Button variant="secondary" onClick={() => setDetailRow(null)}>{t('Close')}</Button>
            </div>
          </Card>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-sm p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold">{t(`Delete ${singularLabel}?`)}</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">{t('This action permanently removes the selected record.')}</p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setDeleteId(null)}>{t('Cancel')}</Button>
              <Button variant="danger" disabled={deleteMut.isPending} onClick={() => deleteMut.mutate(deleteId)}>{t('Delete')}</Button>
            </div>
          </Card>
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-base font-bold">{editing ? t(`Edit ${singularLabel}`) : t(`New ${singularLabel}`)}</h3>
              <Button variant="ghost" className="p-1" onClick={() => setModalOpen(false)}><X className="h-4 w-4" /></Button>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }} className="space-y-3">
              {config.fields.map((f) => (
                <div key={f.name}>
                  {f.type === 'checkbox' ? (
                    <label className="flex items-center gap-2 text-sm font-medium pt-1">
                      <input
                        type="checkbox"
                        checked={Boolean(form[f.name])}
                        onChange={(e) => setForm({ ...form, [f.name]: e.target.checked })}
                        className="accent-emerald-600"
                      />
                      {f.label}
                    </label>
                  ) : f.name === 'patientId' ? (
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        Patient {f.required && <span className="text-rose-500">*</span>}
                      </label>
                      <Input
                        placeholder="Filter patients by name or code..."
                        value={patientFilter}
                        onChange={(e) => setPatientFilter(e.target.value)}
                        className="text-xs py-1.5"
                      />
                      <Select required={f.required} value={String(form[f.name] ?? '')} onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}>
                        <option value="">Select patient...</option>
                        {filteredPatients.map((p: any) => (
                          <option key={p.id} value={p.id}>
                            {p.firstName} {p.lastName} ({p.patientCode}) — {p.gender}
                          </option>
                        ))}
                      </Select>
                    </div>
                  ) : f.name === 'pregnancyRecordId' ? (
                    <>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Pregnancy Record {f.required && <span className="text-rose-500">*</span>}
                      </label>
                      <Select required={f.required} value={String(form[f.name] ?? '')} onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}>
                        <option value="">Select patient pregnancy...</option>
                        {pregRows.map((p: any) => (
                          <option key={p.id} value={p.id}>
                            {p.patientName ?? 'Linked Patient'} — EDD {fmtDateOnly(p.eddDate)}
                          </option>
                        ))}
                      </Select>
                    </>
                  ) : f.name === 'unitId' ? (
                    <>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Blood Unit {f.required && <span className="text-rose-500">*</span>}
                      </label>
                      <Select required={f.required} value={String(form[f.name] ?? '')} onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}>
                        <option value="">Select blood unit...</option>
                        {unitRows.map((u: any) => (
                          <option key={u.id} value={u.id}>
                            {u.bagCode} — {u.bloodGroup} {u.component} ({fmtEnum(u.status)})
                          </option>
                        ))}
                      </Select>
                    </>
                  ) : f.type === 'photo' ? (
                    <PhotoUploader
                      category={f.category ?? 'visitors'}
                      label={`${f.label} (optional)`}
                      shape="rounded"
                      compact
                      enableCamera
                      fallbackName={String(form.visitorName ?? form.name ?? 'Visitor')}
                      value={String(form[f.name] ?? '')}
                      onChange={(url) => setForm({ ...form, [f.name]: url ?? '' })}
                    />
                  ) : (
                    <>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                        {f.label} {f.required && <span className="text-rose-500">*</span>}
                      </label>
                      {f.type === 'select' ? (
                        <Select required={f.required} value={String(form[f.name] ?? '')} onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}>
                          <option value="">Select {f.label}...</option>
                          {(f.options ?? []).map((opt) => <option key={opt} value={opt}>{fmtEnum(opt)}</option>)}
                        </Select>
                      ) : f.type === 'textarea' ? (
                        <textarea
                          required={f.required}
                          rows={3}
                          value={String(form[f.name] ?? '')}
                          onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      ) : (
                        <Input
                          type={f.type ?? 'text'}
                          step={f.type === 'number' ? 'any' : undefined}
                          required={f.required}
                          value={String(form[f.name] ?? '')}
                          onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}
                        />
                      )}
                    </>
                  )}
                </div>
              ))}
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>{t('Cancel')}</Button>
                <Button type="submit" disabled={saveMut.isPending}>
                  {saveMut.isPending ? t('Saving...') : editing ? t('Save Changes') : t(`Create ${singularLabel}`)}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </Card>
  );
}

export function CrudModulePage({
  title,
  subtitle,
  resources,
}: {
  title: string;
  subtitle: string;
  resources: CrudResourceConfig[];
}) {
  const { t } = useLanguage();
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t(title)}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">{t(subtitle)}</p>
      </div>
      {resources.map((r) => <CrudSection key={r.key} config={r} />)}
    </div>
  );
}
