import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, FileDown, FileText, Handshake, Pencil, Plus, Search, Trash2, Upload, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { downloadCsvFile, fmtCurrency, fmtDateOnly, fmtEnum, sortByNameAsc } from '../../lib/utils';

type RateRow = { service: string; category: string; standardRate: number; contractedRate: number };

const EMPTY = {
  providerId: '',
  name: '',
  feeSchedule: 'Tier-1 Hospital Rate',
  validFrom: '2026-01-01',
  validUntil: '2027-12-31',
  copayPct: '10',
  discountPct: '12',
  creditLimit: '150000',
  slaTurnaroundDays: '21',
  contactName: '',
  contactEmail: '',
  contactPhone: '',
  fileName: '',
};

export function PayerContractsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [rateTarget, setRateTarget] = useState<any | null>(null);
  const [rateRows, setRateRows] = useState<RateRow[]>([]);
  const [delTarget, setDelTarget] = useState<any | null>(null);

  const { data: contracts = [], isLoading } = useQuery<any[]>({ queryKey: ['enterprise', 'payer-contracts'], queryFn: () => apiFetch('/enterprise/payer-contracts') });
  const { data: providers = [] } = useQuery<any[]>({ queryKey: ['insurance-providers'], queryFn: () => apiFetch('/insurance/providers') });
  const sortedProviders = useMemo(() => sortByNameAsc(providers, (p: any) => p.name ?? ''), [providers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contracts.filter((c) => {
      if (statusFilter && c.status !== statusFilter) return false;
      if (!q) return true;
      return `${c.name} ${c.provider?.name ?? c.providerName ?? ''} ${c.feeSchedule ?? ''} ${c.contactName ?? ''}`.toLowerCase().includes(q);
    });
  }, [contracts, search, statusFilter]);

  const kpis = useMemo(() => ({
    total: contracts.length,
    active: contracts.filter((c) => c.status === 'ACTIVE').length,
    expiring: contracts.filter((c) => c.status === 'EXPIRING').length,
    expired: contracts.filter((c) => c.status === 'EXPIRED').length,
  }), [contracts]);

  const invalidate = () => qc.invalidateQueries({ queryKey: ['enterprise', 'payer-contracts'] });

  const saveMut = useMutation({
    mutationFn: () =>
      apiFetch(editing ? `/enterprise/payer-contracts/${editing.id}` : '/enterprise/payer-contracts', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify(form),
      }),
    onSuccess: () => { invalidate(); toast.success(editing ? 'Contract updated' : 'Payer contract added'); setModalOpen(false); setEditing(null); },
    onError: (e: Error) => toast.error(e.message),
  });

  const rateMut = useMutation({
    mutationFn: () =>
      apiFetch(`/enterprise/payer-contracts/${rateTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ rateCard: rateRows }),
      }),
    onSuccess: () => { invalidate(); toast.success('Fee schedule saved'); setRateTarget(null); },
    onError: (e: Error) => toast.error(e.message),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/enterprise/payer-contracts/${id}`, { method: 'DELETE' }),
    onSuccess: () => { invalidate(); toast.success('Contract deleted'); setDelTarget(null); },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleExport = () => {
    downloadCsvFile(
      'payer-contracts.csv',
      ['Provider', 'Contract Name', 'Fee Schedule', 'Co-Pay %', 'Discount %', 'Credit Limit (৳)', 'SLA (Days)', 'Valid From', 'Valid Until', 'Contact', 'Status'],
      filtered.map((c) => [c.provider?.name ?? c.providerName, c.name, c.feeSchedule, c.copayPct, c.discountPct, Number(c.creditLimit).toFixed(2), c.slaTurnaroundDays, fmtDateOnly(c.validFrom), fmtDateOnly(c.validUntil), c.contactEmail ?? '', c.status]),
    );
  };

  const statusTone = (s: string) => (s === 'ACTIVE' ? 'emerald' : s === 'EXPIRING' ? 'amber' : 'rose');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Payer / TPA Contracts</h1>
          <p className="text-sm text-slate-500">Insurance agreements, SLA turnaround terms, co-pay/discount schedules, and structured rate cards.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={handleExport}><FileDown className="h-4 w-4" /> Export CSV</Button>
          <Button onClick={() => { setEditing(null); setForm({ ...EMPTY, providerId: providers[0]?.id ?? '' }); setModalOpen(true); }}><Plus className="h-4 w-4" /> Add Contract</Button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="p-4 flex items-center gap-3"><Handshake className="h-5 w-5 text-blue-600" /><div><p className="text-xs text-slate-500">Total Contracts</p><p className="text-xl font-bold">{kpis.total}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><CheckCircle2 className="h-5 w-5 text-emerald-600" /><div><p className="text-xs text-slate-500">Active</p><p className="text-xl font-bold text-emerald-600">{kpis.active}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><Clock className="h-5 w-5 text-amber-600" /><div><p className="text-xs text-slate-500">Expiring ≤ 60d</p><p className="text-xl font-bold text-amber-600">{kpis.expiring}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><XCircle className="h-5 w-5 text-rose-600" /><div><p className="text-xs text-slate-500">Expired</p><p className="text-xl font-bold text-rose-600">{kpis.expired}</p></div></Card>
      </div>

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search provider, contract name..." className="pl-8" />
          </div>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-40">
            <option value="">All Statuses</option>
            {sortByNameAsc(['ACTIVE', 'EXPIRED', 'EXPIRING'], fmtEnum).map((st) => (
              <option key={st} value={st}>{fmtEnum(st)}</option>
            ))}
          </Select>
        </div>

        <div className="overflow-x-auto">
          {isLoading ? <p className="text-sm text-slate-500 py-6 text-center">Loading payer contracts...</p> : (
            <table className="w-full text-sm text-left border-collapse">
              <thead><tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900"><th className="px-3 py-2.5">Insurance Provider</th><th className="px-3 py-2.5">Contract / Fee Tier</th><th className="px-3 py-2.5">Commercial Terms</th><th className="px-3 py-2.5">Validity Window</th><th className="px-3 py-2.5">Contact / File</th><th className="px-3 py-2.5">Status</th><th className="px-3 py-2.5 text-right">Actions</th></tr></thead>
              <tbody>
                {filtered.map((c) => (
                  <tr key={c.id} className="border-b border-slate-100 dark:border-slate-800/70 align-top">
                    <td className="px-3 py-2.5 font-semibold">{c.provider?.name ?? c.providerName ?? '—'}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium">{c.name}</div>
                      <div className="text-xs text-slate-500">{c.feeSchedule ?? 'Standard'}</div>
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      <div>Co-Pay: <strong>{c.copayPct}%</strong> • Disc: <strong>{c.discountPct}%</strong></div>
                      <div className="text-slate-500">Limit: {fmtCurrency(Number(c.creditLimit))} • SLA: {c.slaTurnaroundDays}d</div>
                    </td>
                    <td className="px-3 py-2.5 text-xs whitespace-nowrap">
                      <div>{fmtDateOnly(c.validFrom)} → {fmtDateOnly(c.validUntil)}</div>
                      <div className="text-slate-500">{c.daysRemaining >= 0 ? `${c.daysRemaining}d remaining` : `${Math.abs(c.daysRemaining)}d overdue`}</div>
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      <div>{c.contactEmail ?? '—'}</div>
                      <div className="text-slate-500">{c.contactPhone ?? ''}</div>
                      {c.fileName && <div className="text-emerald-600 flex items-center gap-1 mt-0.5"><FileText className="h-3 w-3" /> {c.fileName}</div>}
                    </td>
                    <td className="px-3 py-2.5"><Badge tone={statusTone(c.status)}>{fmtEnum(c.status)}</Badge></td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button variant="secondary" className="py-1 px-2 text-xs" onClick={() => { setRateTarget(c); setRateRows(Array.isArray(c.rateCard) ? c.rateCard : []); }}>Rate Card</Button>
                        <Button variant="ghost" className="py-1 px-1.5" onClick={() => { setEditing(c); setForm({ providerId: c.providerId, name: c.name, feeSchedule: c.feeSchedule ?? '', validFrom: String(c.validFrom).slice(0, 10), validUntil: String(c.validUntil).slice(0, 10), copayPct: String(c.copayPct ?? 10), discountPct: String(c.discountPct ?? 12), creditLimit: String(c.creditLimit ?? 150000), slaTurnaroundDays: String(c.slaTurnaroundDays ?? 21), contactName: c.contactName ?? '', contactEmail: c.contactEmail ?? '', contactPhone: c.contactPhone ?? '', fileName: c.fileName ?? '' }); setModalOpen(true); }}><Pencil className="h-3.5 w-3.5" /></Button>
                        <Button variant="ghost" className="py-1 px-1.5 text-rose-600" onClick={() => setDelTarget(c)}><Trash2 className="h-3.5 w-3.5" /></Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-sm text-slate-400">No contracts match your filters.</td></tr>}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {modalOpen && (
        <QuickModal title={editing ? `Edit Contract — ${editing.name}` : 'New Payer / TPA Contract'} size="lg" onClose={() => setModalOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Insurance Provider *</label>
                <SearchableSelect
                  required
                  value={form.providerId}
                  onChange={(v) => setForm({ ...form, providerId: v })}
                  placeholder="Select provider..."
                  searchPlaceholder="Search insurance provider..."
                  options={sortedProviders.map((p: any) => ({ value: p.id, label: p.name }))}
                />
              </div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Contract Name *</label><Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Fee Schedule Tier</label><Input value={form.feeSchedule} onChange={(e) => setForm({ ...form, feeSchedule: e.target.value })} /></div>
              <div className="grid grid-cols-2 gap-2">
                <div><label className="block text-xs font-medium text-slate-600 mb-1">Co-Pay %</label><Input type="number" min={0} max={100} value={form.copayPct} onChange={(e) => setForm({ ...form, copayPct: e.target.value })} /></div>
                <div><label className="block text-xs font-medium text-slate-600 mb-1">Discount %</label><Input type="number" min={0} max={100} value={form.discountPct} onChange={(e) => setForm({ ...form, discountPct: e.target.value })} /></div>
              </div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Credit Limit (৳)</label><Input type="number" min={0} value={form.creditLimit} onChange={(e) => setForm({ ...form, creditLimit: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">SLA Turnaround (Days)</label><Input type="number" min={1} value={form.slaTurnaroundDays} onChange={(e) => setForm({ ...form, slaTurnaroundDays: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Valid From *</label><Input required type="date" value={form.validFrom} onChange={(e) => setForm({ ...form, validFrom: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Valid Until *</label><Input required type="date" value={form.validUntil} onChange={(e) => setForm({ ...form, validUntil: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Contact Email</label><Input type="email" value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Contact Phone</label><Input value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} /></div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Attach Signed Contract (PDF)</label>
              <label className="flex items-center gap-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 px-3 py-2 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-900">
                <Upload className="h-4 w-4 text-emerald-600" />
                <span>{form.fileName || 'Click to choose contract PDF file...'}</span>
                <input type="file" accept=".pdf,.doc,.docx" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) setForm({ ...form, fileName: f.name }); }} />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button><Button type="submit" disabled={saveMut.isPending}>{editing ? 'Save Changes' : 'Add Contract'}</Button></div>
          </form>
        </QuickModal>
      )}

      {rateTarget && (
        <QuickModal title={`Fee-Schedule Rate Card — ${rateTarget.provider?.name}`} size="lg" onClose={() => setRateTarget(null)}>
          <div className="space-y-3">
            <div className="text-xs text-slate-500 flex flex-wrap gap-4">
              <span><strong>Co-Pay:</strong> {rateTarget.copayPct}%</span>
              <span><strong>Discount:</strong> {rateTarget.discountPct}%</span>
              <span><strong>SLA:</strong> {rateTarget.slaTurnaroundDays} days</span>
            </div>
            <table className="w-full text-xs border-collapse">
              <thead><tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500"><th className="py-2 text-left">Service</th><th className="py-2 text-left">Category</th><th className="py-2 text-right">Standard (৳)</th><th className="py-2 text-right">Contracted (৳)</th></tr></thead>
              <tbody>
                {rateRows.map((row, idx) => (
                  <tr key={idx} className="border-b border-slate-100 dark:border-slate-800">
                    <td className="py-1.5 pr-2"><Input className="py-1 text-xs" value={row.service} onChange={(e) => { const n = [...rateRows]; n[idx] = { ...row, service: e.target.value }; setRateRows(n); }} /></td>
                    <td className="py-1.5 pr-2">
                      <Select
                        className="py-1 text-xs w-32"
                        value={row.category}
                        onChange={(e) => { const n = [...rateRows]; n[idx] = { ...row, category: e.target.value }; setRateRows(n); }}
                      >
                        {sortByNameAsc(
                          Array.from(new Set(['CONSULTATION', 'DIAGNOSTIC', 'INPATIENT', 'LABORATORY', 'PHARMACY', 'PROCEDURE', 'RADIOLOGY', 'SURGERY', ...(row.category ? [row.category] : [])])),
                          fmtEnum,
                        ).map((cat) => (
                          <option key={cat} value={cat}>{fmtEnum(cat)}</option>
                        ))}
                      </Select>
                    </td>
                    <td className="py-1.5 pr-2"><Input type="number" className="py-1 text-xs w-24 text-right ml-auto" value={row.standardRate} onChange={(e) => { const n = [...rateRows]; n[idx] = { ...row, standardRate: Number(e.target.value) }; setRateRows(n); }} /></td>
                    <td className="py-1.5"><Input type="number" className="py-1 text-xs w-24 text-right ml-auto" value={row.contractedRate} onChange={(e) => { const n = [...rateRows]; n[idx] = { ...row, contractedRate: Number(e.target.value) }; setRateRows(n); }} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex justify-between pt-2">
              <Button type="button" variant="secondary" className="text-xs" onClick={() => setRateRows([...rateRows, { service: 'New Procedure', category: 'PROCEDURE', standardRate: 200, contractedRate: 165 }])}>+ Add Rate Line</Button>
              <div className="flex gap-2">
                <Button variant="secondary" onClick={() => setRateTarget(null)}>Cancel</Button>
                <Button onClick={() => rateMut.mutate()} disabled={rateMut.isPending}>Save Rate Card</Button>
              </div>
            </div>
          </div>
        </QuickModal>
      )}

      {delTarget && (
        <QuickModal title="Delete Payer Contract" onClose={() => setDelTarget(null)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">Delete contract <strong>{delTarget.name}</strong>?</p>
          <div className="flex justify-end gap-2 pt-4"><Button variant="secondary" onClick={() => setDelTarget(null)}>Cancel</Button><Button variant="danger" onClick={() => delMut.mutate(delTarget.id)}>Delete</Button></div>
        </QuickModal>
      )}
    </div>
  );
}
