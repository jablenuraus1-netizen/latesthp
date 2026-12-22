import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, CheckCircle2, CreditCard, FileDown, Landmark, Plus, Printer, RotateCcw, Search } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal, downloadAuthFile } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtCurrency, fmtDateOnly, fmtEnum } from '../../lib/utils';

const PAGE_SIZE = 10;

export function PaymentsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [sortBy, setSortBy] = useState<'date_desc' | 'date_asc' | 'amount_desc'>('date_desc');
  const [page, setPage] = useState(1);

  const [payOpen, setPayOpen] = useState(false);
  const [refundTarget, setRefundTarget] = useState<any | null>(null);
  const [form, setForm] = useState({
    invoiceId: '',
    amount: '',
    method: 'CASH',
    paidAt: new Date().toISOString().slice(0, 10),
    reference: '',
    notes: '',
  });
  const [refForm, setRefForm] = useState({ amount: '', reason: '' });

  const { data: payments = [], isLoading } = useQuery<any[]>({ queryKey: ['payments'], queryFn: () => apiFetch('/payments') });
  const { data: invoices = [] } = useQuery<any[]>({ queryKey: ['invoices'], queryFn: () => apiFetch('/billing/invoices') });

  const selectedInvoice = useMemo(() => invoices.find((i: any) => i.id === form.invoiceId), [invoices, form.invoiceId]);
  const selectedRemaining = selectedInvoice ? Math.max(0, Number(selectedInvoice.totalAmount) - Number(selectedInvoice.paidAmount)) : 0;

  const payMut = useMutation({
    mutationFn: () =>
      apiFetch('/payments', {
        method: 'POST',
        body: JSON.stringify({ ...form, amount: Number(form.amount) }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['payments'] });
      qc.invalidateQueries({ queryKey: ['invoices'] });
      toast.success('Payment recorded');
      setPayOpen(false);
      setForm({ invoiceId: '', amount: '', method: 'CASH', paidAt: new Date().toISOString().slice(0, 10), reference: '', notes: '' });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const refMut = useMutation({
    mutationFn: () =>
      apiFetch(`/payments/${refundTarget.id}/refund`, {
        method: 'POST',
        body: JSON.stringify({ amount: Number(refForm.amount), reason: refForm.reason }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['payments'] });
      qc.invalidateQueries({ queryKey: ['invoices'] });
      toast.success('Refund issued');
      setRefundTarget(null);
      setRefForm({ amount: '', reason: '' });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const kpis = useMemo(() => {
    const gross = payments.reduce((s, p) => s + Number(p.amount ?? 0), 0);
    const refunded = payments.reduce((s, p) => s + Number(p.refundedAmount ?? 0), 0);
    const cash = payments.filter((p) => p.method === 'CASH').reduce((s, p) => s + Number(p.netAmount ?? p.amount), 0);
    const card = payments.filter((p) => p.method === 'CARD').reduce((s, p) => s + Number(p.netAmount ?? p.amount), 0);
    const bank = payments.filter((p) => ['BANK_TRANSFER', 'MOBILE_WALLET', 'MOBILE_MONEY', 'INSURANCE'].includes(p.method)).reduce((s, p) => s + Number(p.netAmount ?? p.amount), 0);
    const todayStr = new Date().toISOString().slice(0, 10);
    const todayRows = payments.filter((p) => String(p.paidAt).slice(0, 10) === todayStr);
    const todayGross = todayRows.reduce((s, p) => s + Number(p.amount ?? 0), 0);
    const todayRefunded = todayRows.reduce((s, p) => s + Number(p.refundedAmount ?? 0), 0);
    const todayNet = Math.max(0, todayGross - todayRefunded);
    return {
      gross,
      refunded,
      net: Math.max(0, gross - refunded),
      cash,
      card,
      bank,
      todayCount: todayRows.length,
      todayGross,
      todayRefunded,
      todayNet,
    };
  }, [payments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = payments.filter((p) => {
      if (methodFilter && p.method !== methodFilter) return false;
      if (statusFilter && (p.status ?? 'PAID') !== statusFilter) return false;
      if (dateFilter && String(p.paidAt).slice(0, 10) !== dateFilter) return false;
      if (!q) return true;
      return `${p.paymentCode} ${p.invoice?.invoiceCode ?? ''} ${p.patient?.firstName ?? ''} ${p.patient?.lastName ?? ''} ${p.reference ?? ''}`.toLowerCase().includes(q);
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'date_asc') return new Date(a.paidAt).getTime() - new Date(b.paidAt).getTime();
      if (sortBy === 'amount_desc') return Number(b.amount) - Number(a.amount);
      return new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime();
    });
  }, [payments, search, methodFilter, statusFilter, dateFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const statusTone = (s: string) => (s === 'REFUNDED' ? 'rose' : s === 'PARTIAL' ? 'amber' : 'emerald');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Payments &amp; Cash</h1>
          <p className="text-sm text-slate-500">Record collections, issue refunds, print receipts, and reconcile daily cash drawers.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => downloadAuthFile('/api/payments/export/csv', 'payments-export.csv')}>
            <FileDown className="h-4 w-4" /> Export CSV
          </Button>
          <Button onClick={() => setPayOpen(true)}>
            <Plus className="h-4 w-4" /> Record Payment
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="p-4 flex items-center gap-3">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs text-slate-500">Net Collected (after refunds)</p>
            <p className="text-xl font-bold text-emerald-600 tabular-nums">{fmtCurrency(kpis.net)}</p>
            {kpis.refunded > 0 && (
              <p className="text-[11px] text-slate-500 tabular-nums">Gross {fmtCurrency(kpis.gross)} · -{fmtCurrency(kpis.refunded)} ref.</p>
            )}
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-3"><Banknote className="h-5 w-5 text-teal-600 shrink-0" /><div><p className="text-xs text-slate-500">Cash Total (Net)</p><p className="text-xl font-bold tabular-nums">{fmtCurrency(kpis.cash)}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><CreditCard className="h-5 w-5 text-blue-600 shrink-0" /><div><p className="text-xs text-slate-500">Card Total (Net)</p><p className="text-xl font-bold tabular-nums">{fmtCurrency(kpis.card)}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><Landmark className="h-5 w-5 text-indigo-600 shrink-0" /><div><p className="text-xs text-slate-500">Bank / Transfer / Other</p><p className="text-xl font-bold tabular-nums">{fmtCurrency(kpis.bank)}</p></div></Card>
      </div>

      <Card className="p-4 bg-slate-50/70 dark:bg-slate-900/60 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-semibold uppercase tracking-wide text-slate-500">End-of-Day Reconciliation Summary</p>
            <p className="text-slate-600 dark:text-slate-400 mt-0.5">
              Today&apos;s Drawer ({fmtDateOnly(new Date())}): <strong>{kpis.todayCount}</strong> {kpis.todayCount === 1 ? 'transaction' : 'transactions'}
            </p>
          </div>
          <div className="flex flex-wrap gap-5 tabular-nums">
            <div><span className="text-slate-500">Today Gross:</span> <strong className="ml-1">{fmtCurrency(kpis.todayGross)}</strong></div>
            <div><span className="text-slate-500">Today Refunds:</span> <strong className="ml-1 text-rose-600">-{fmtCurrency(kpis.todayRefunded)}</strong></div>
            <div><span className="text-slate-500">Today Net Drawer:</span> <strong className="ml-1 text-emerald-600">{fmtCurrency(kpis.todayNet)}</strong></div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">All-Time Cumulative Totals</span>
          <div className="flex flex-wrap gap-5 tabular-nums">
            <div><span className="text-slate-500">All-Time Gross:</span> <strong className="ml-1">{fmtCurrency(kpis.gross)}</strong></div>
            <div><span className="text-slate-500">All-Time Refunds:</span> <strong className="ml-1 text-rose-600">-{fmtCurrency(kpis.refunded)}</strong></div>
            <div><span className="text-slate-500">All-Time Net Collected:</span> <strong className="ml-1 text-emerald-600">{fmtCurrency(kpis.net)}</strong></div>
          </div>
        </div>
      </Card>

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search receipt, invoice, patient..." className="pl-8" />
          </div>
          <Select value={methodFilter} onChange={(e) => { setMethodFilter(e.target.value); setPage(1); }} className="w-40">
            <option value="">All Methods</option>
            <option value="BANK_TRANSFER">Bank Transfer</option>
            <option value="CARD">Card</option>
            <option value="CASH">Cash</option>
            <option value="INSURANCE">Insurance</option>
            <option value="MOBILE_WALLET">Mobile Wallet</option>
          </Select>
          <Select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="w-36">
            <option value="">All Statuses</option>
            <option value="PAID">Paid</option>
            <option value="PARTIAL">Partial</option>
            <option value="REFUNDED">Refunded</option>
          </Select>
          <Input type="date" value={dateFilter} onChange={(e) => { setDateFilter(e.target.value); setPage(1); }} className="w-40" />
          <Select value={sortBy} onChange={(e) => setSortBy(e.target.value as any)} className="w-40">
            <option value="amount_desc">Highest Amount</option>
            <option value="date_desc">Newest First</option>
            <option value="date_asc">Oldest First</option>
          </Select>
        </div>

        <div className="overflow-x-auto">
          {isLoading ? <p className="text-sm text-slate-500 py-6 text-center">Loading payments...</p> : (
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900">
                  <th className="px-3 py-2.5">Patient</th>
                  <th className="px-3 py-2.5">Reference</th>
                  <th className="px-3 py-2.5 text-right">Amount</th>
                  <th className="px-3 py-2.5">Method</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Payment Date</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {paged.map((p) => {
                  const st = p.status ?? 'PAID';
                  const refundable = Math.max(0, Number(p.amount) - Number(p.refundedAmount ?? 0));
                  return (
                    <tr key={p.id} className="border-b border-slate-100 dark:border-slate-800/70 hover:bg-slate-50/70 dark:hover:bg-slate-900/50">
                      <td className="px-3 py-2.5 font-medium">{p.patient ? `${p.patient.firstName} ${p.patient.lastName}` : '—'}</td>
                      <td className="px-3 py-2.5 text-xs text-slate-600 dark:text-slate-300">{p.reference || p.notes || 'Counter Payment'}</td>
                      <td className="px-3 py-2.5 text-right font-medium">
                        <div>{fmtCurrency(Number(p.amount))}</div>
                        {Number(p.refundedAmount ?? 0) > 0 && <div className="text-[11px] text-rose-600">-{fmtCurrency(Number(p.refundedAmount))} ref.</div>}
                      </td>
                      <td className="px-3 py-2.5"><Badge tone="blue">{fmtEnum(p.method)}</Badge></td>
                      <td className="px-3 py-2.5"><Badge tone={statusTone(st)}>{fmtEnum(st)}</Badge></td>
                      <td className="px-3 py-2.5 text-xs whitespace-nowrap">{fmtDateOnly(p.paidAt)}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button variant="secondary" className="py-1 px-2 text-xs" onClick={() => downloadAuthFile(`/api/payments/${p.id}/receipt`, `receipt-${p.paymentCode}.pdf`)}>
                            <Printer className="h-3.5 w-3.5" /> Receipt
                          </Button>
                          {refundable > 0 && (
                            <Button
                              variant="secondary"
                              className="py-1 px-2 text-xs border-rose-300 text-rose-700 hover:bg-rose-50"
                              onClick={() => { setRefundTarget(p); setRefForm({ amount: refundable.toFixed(2), reason: '' }); }}
                            >
                              <RotateCcw className="h-3.5 w-3.5" /> Refund
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {paged.length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center text-sm text-slate-400">No payments match your filters.</td></tr>}
              </tbody>
            </table>
          )}
        </div>

        <div className="flex items-center justify-between pt-2 text-xs text-slate-500">
          <span>Showing {paged.length} of {filtered.length} {filtered.length === 1 ? 'payment' : 'payments'}</span>
          <div className="flex items-center gap-2">
            <Button variant="secondary" className="py-1 px-2.5 text-xs" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>Prev</Button>
            <span>Page {safePage} of {totalPages}</span>
            <Button variant="secondary" className="py-1 px-2.5 text-xs" disabled={safePage >= totalPages} onClick={() => setPage(safePage + 1)}>Next</Button>
          </div>
        </div>
      </Card>

      {payOpen && (
        <QuickModal title="Record Payment" onClose={() => setPayOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); payMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Invoice *</label>
              <SearchableSelect
                required
                value={form.invoiceId}
                onChange={(val) => {
                  const inv = invoices.find((i: any) => i.id === val);
                  const bal = inv ? Math.max(0, Number(inv.totalAmount) - Number(inv.paidAmount)) : 0;
                  setForm({ ...form, invoiceId: val, amount: bal > 0 ? bal.toFixed(2) : '' });
                }}
                options={invoices
                  .filter((i: any) => i.status !== 'VOID')
                  .map((i: any) => ({
                    value: i.id,
                    label: i.patient ? `${i.patient.firstName} ${i.patient.lastName}` : i.invoiceCode,
                    sublabel: `Due ${fmtCurrency(Math.max(0, Number(i.totalAmount) - Number(i.paidAmount)))} · ${fmtDateOnly(i.createdAt)}`,
                  }))}
                placeholder="Select invoice..."
                searchPlaceholder="Search patient or balance..."
              />
            </div>
            {selectedInvoice && (
              <div className="rounded-lg bg-slate-50 dark:bg-slate-900 p-2.5 text-xs flex justify-between">
                <span>Remaining Balance</span>
                <strong className={selectedRemaining > 0 ? 'text-rose-600' : 'text-emerald-600'}>{fmtCurrency(selectedRemaining)}</strong>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Amount (৳) *</label><Input required type="number" step="0.01" min={0.01} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Payment Date *</label><Input required type="date" value={form.paidAt} onChange={(e) => setForm({ ...form, paidAt: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Method</label>
                <Select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="CARD">Card</option>
                  <option value="CASH">Cash</option>
                  <option value="INSURANCE">Insurance</option>
                  <option value="MOBILE_WALLET">Mobile Wallet</option>
                </Select>
              </div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Reference</label><Input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} placeholder="Txn / Auth #" /></div>
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Notes</label><Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Optional receipt note..." /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setPayOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={payMut.isPending}>{payMut.isPending ? 'Saving...' : 'Save Payment'}</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {refundTarget && (
        <QuickModal title={`Refund — ${refundTarget.paymentCode}`} onClose={() => setRefundTarget(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); refMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Refund Amount (৳) *</label>
              <Input required type="number" step="0.01" min={0.01} max={Math.max(0.01, Number(refundTarget.amount) - Number(refundTarget.refundedAmount ?? 0))} value={refForm.amount} onChange={(e) => setRefForm({ ...refForm, amount: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Reason *</label>
              <Input required value={refForm.reason} onChange={(e) => setRefForm({ ...refForm, reason: e.target.value })} placeholder="Cancelled service, overpayment..." />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setRefundTarget(null)}>Cancel</Button>
              <Button type="submit" variant="danger" disabled={refMut.isPending}>Issue Refund</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
