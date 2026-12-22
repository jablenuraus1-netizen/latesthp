import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ArrowDownLeft, ArrowUpRight, CreditCard, FileDown, Search } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { downloadCsvFile, fmtCurrency, fmtDateOnly, fmtEnum, fmtPlural } from '../../lib/utils';

export function ArApPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'all' | 'ar' | 'ap'>('all');
  const [arTarget, setArTarget] = useState<any | null>(null);
  const [arForm, setArForm] = useState({ amount: '', method: 'BANK_TRANSFER', reference: '' });
  const [apTarget, setApTarget] = useState<any | null>(null);
  const [apForm, setApForm] = useState({ amount: '', reference: '' });

  const { data, isLoading } = useQuery<any>({ queryKey: ['enterprise', 'ar-ap'], queryFn: () => apiFetch('/enterprise/ar-ap') });

  const receivables: any[] = data?.receivables ?? [];
  const payables: any[] = (data?.payables ?? []).filter((p: any) => p.status !== 'DRAFT' && p.status !== 'CANCELLED');

  const arMut = useMutation({
    mutationFn: () =>
      apiFetch('/payments', {
        method: 'POST',
        body: JSON.stringify({ invoiceId: arTarget.id, amount: Number(arForm.amount), method: arForm.method, reference: arForm.reference || undefined }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['enterprise', 'ar-ap'] });
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['payments'] });
      toast.success('Receivable payment recorded');
      setArTarget(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const apMut = useMutation({
    mutationFn: () =>
      apiFetch('/enterprise/ar-ap/settle-payable', {
        method: 'POST',
        body: JSON.stringify({ poId: apTarget.id, amount: Number(apForm.amount), reference: apForm.reference || undefined }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['enterprise', 'ar-ap'] });
      toast.success('Vendor payable settled');
      setApTarget(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const q = search.trim().toLowerCase();
  const filteredAr = useMemo(
    () => receivables.filter((r) => !q || `${r.invoiceCode} ${r.patientName ?? ''} ${r.patient?.firstName ?? ''} ${r.patient?.lastName ?? ''}`.toLowerCase().includes(q)),
    [receivables, q],
  );
  const filteredAp = useMemo(
    () => payables.filter((p) => !q || `${p.poNumber} ${p.supplierName ?? ''} ${p.supplier?.name ?? ''}`.toLowerCase().includes(q)),
    [payables, q],
  );

  const totalAr = receivables.reduce((s, r) => s + Number(r.balanceDue ?? Math.max(0, r.totalAmount - r.paidAmount)), 0);
  const totalAp = payables.reduce((s, p) => s + Number(p.balanceDue ?? Math.max(0, p.totalCost - (p.paidAmount ?? 0))), 0);
  const overdueAr = receivables.filter((r) => Number(r.daysOld ?? 0) > 30).length;

  const handleExport = () => {
    downloadCsvFile(
      'ar-ap-ledger.csv',
      ['Type', 'Reference', 'Party Name', 'Due Date', 'Aging', 'Total (৳)', 'Paid (৳)', 'Balance Due (৳)', 'Status'],
      [
        ...filteredAr.map((r) => ['AR', r.invoiceCode, r.patientName ?? `${r.patient?.firstName ?? ''} ${r.patient?.lastName ?? ''}`.trim(), fmtDateOnly(r.dueDate), `${r.agingBucket}d`, Number(r.totalAmount).toFixed(2), Number(r.paidAmount).toFixed(2), Number(r.balanceDue).toFixed(2), r.status]),
        ...filteredAp.map((p) => ['AP', p.poNumber, p.supplierName ?? p.supplier?.name ?? '', fmtDateOnly(p.dueDate), `${p.agingBucket}d`, Number(p.totalCost).toFixed(2), Number(p.paidAmount ?? 0).toFixed(2), Number(p.balanceDue).toFixed(2), p.payableStatus ?? p.status]),
      ],
    );
  };

  const agingTone = (b: string) => (b === '90+' ? 'rose' : b === '61-90' ? 'orange' : b === '31-60' ? 'amber' : 'emerald');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">AR / AP Ledger</h1>
          <p className="text-sm text-slate-500">Open patient receivables and approved/received vendor payables (DRAFT POs excluded).</p>
        </div>
        <Button variant="secondary" onClick={handleExport}><FileDown className="h-4 w-4" /> Export CSV</Button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="p-4 flex items-center gap-3"><ArrowDownLeft className="h-5 w-5 text-emerald-600 shrink-0" /><div><p className="text-xs text-slate-500">Open Receivables (AR)</p><p className="text-xl font-bold text-emerald-600">{fmtCurrency(totalAr)}</p><p className="text-[11px] text-slate-400">{fmtPlural(receivables.length, 'invoice')}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><ArrowUpRight className="h-5 w-5 text-rose-600 shrink-0" /><div><p className="text-xs text-slate-500">Open Payables (AP)</p><p className="text-xl font-bold text-rose-600">{fmtCurrency(totalAp)}</p><p className="text-[11px] text-slate-400">{fmtPlural(payables.length, 'approved/received PO', 'approved/received POs')}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><CreditCard className="h-5 w-5 text-blue-600 shrink-0" /><div><p className="text-xs text-slate-500">Net Working Position</p><p className={`text-xl font-bold ${totalAr - totalAp >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{fmtCurrency(totalAr - totalAp)}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><AlertCircle className="h-5 w-5 text-amber-600 shrink-0" /><div><p className="text-xs text-slate-500">AR Over 30 Days</p><p className="text-xl font-bold text-amber-600">{overdueAr}</p></div></Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1">
          <button type="button" onClick={() => setTab('all')} className={`px-3 py-1.5 text-xs font-medium rounded-md ${tab === 'all' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}>All Ledger</button>
          <button type="button" onClick={() => setTab('ar')} className={`px-3 py-1.5 text-xs font-medium rounded-md ${tab === 'ar' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}>Receivables ({filteredAr.length})</button>
          <button type="button" onClick={() => setTab('ap')} className={`px-3 py-1.5 text-xs font-medium rounded-md ${tab === 'ap' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}>Payables ({filteredAp.length})</button>
        </div>
        <div className="relative w-64">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search invoice, patient, supplier..." className="pl-8" />
        </div>
      </div>

      {isLoading ? (
        <Card className="p-6 text-sm text-slate-500 text-center">Loading AR/AP ledger...</Card>
      ) : (
        <div className="space-y-4">
          {(tab === 'all' || tab === 'ar') && (
            <Card className="p-4 space-y-3 overflow-x-auto">
              <div className="flex items-center gap-2"><h2 className="font-semibold">Accounts Receivable (Patients)</h2><Badge tone="emerald">{filteredAr.length}</Badge></div>
              <table className="w-full text-sm text-left border-collapse">
                <thead><tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900"><th className="px-3 py-2">Patient</th><th className="px-3 py-2">Due Date</th><th className="px-3 py-2">Aging</th><th className="px-3 py-2 text-right">Total</th><th className="px-3 py-2 text-right">Balance Due</th><th className="px-3 py-2">Status</th><th className="px-3 py-2 text-right">Action</th></tr></thead>
                <tbody>
                  {filteredAr.map((r) => (
                    <tr key={r.id} className="border-b border-slate-100 dark:border-slate-800/70">
                      <td className="px-3 py-2 font-medium">{r.patientName ?? `${r.patient?.firstName ?? ''} ${r.patient?.lastName ?? ''}`}</td>
                      <td className="px-3 py-2 text-xs whitespace-nowrap">{fmtDateOnly(r.dueDate)}</td>
                      <td className="px-3 py-2"><Badge tone={agingTone(r.agingBucket)}>{r.agingBucket}d</Badge></td>
                      <td className="px-3 py-2 text-right">{fmtCurrency(Number(r.totalAmount))}</td>
                      <td className="px-3 py-2 text-right font-semibold text-rose-600">{fmtCurrency(Number(r.balanceDue))}</td>
                      <td className="px-3 py-2"><Badge tone={r.status === 'PARTIAL' ? 'amber' : 'rose'}>{fmtEnum(r.status)}</Badge></td>
                      <td className="px-3 py-2 text-right"><Button className="py-1 px-2.5 text-xs" onClick={() => { setArTarget(r); setArForm({ amount: Number(r.balanceDue).toFixed(2), method: 'BANK_TRANSFER', reference: '' }); }}>Record Payment</Button></td>
                    </tr>
                  ))}
                  {filteredAr.length === 0 && <tr><td colSpan={7} className="py-6 text-center text-xs text-slate-400">No open receivables.</td></tr>}
                </tbody>
              </table>
            </Card>
          )}

          {(tab === 'all' || tab === 'ap') && (
            <Card className="p-4 space-y-3 overflow-x-auto">
              <div className="flex items-center gap-2"><h2 className="font-semibold">Accounts Payable (Vendors)</h2><Badge tone="blue">{filteredAp.length}</Badge></div>
              <table className="w-full text-sm text-left border-collapse">
                <thead><tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900"><th className="px-3 py-2">Supplier</th><th className="px-3 py-2">PO Status</th><th className="px-3 py-2">Due Date</th><th className="px-3 py-2">Aging</th><th className="px-3 py-2 text-right">Total</th><th className="px-3 py-2 text-right">Balance Due</th><th className="px-3 py-2 text-right">Action</th></tr></thead>
                <tbody>
                  {filteredAp.map((p) => (
                    <tr key={p.id} className="border-b border-slate-100 dark:border-slate-800/70">
                      <td className="px-3 py-2 font-medium">{p.supplierName ?? p.supplier?.name ?? '—'}</td>
                      <td className="px-3 py-2"><Badge tone={p.status === 'RECEIVED' ? 'emerald' : 'blue'}>{fmtEnum(p.status)}</Badge></td>
                      <td className="px-3 py-2 text-xs whitespace-nowrap">{fmtDateOnly(p.dueDate)}</td>
                      <td className="px-3 py-2"><Badge tone={agingTone(p.agingBucket)}>{p.agingBucket}d</Badge></td>
                      <td className="px-3 py-2 text-right">{fmtCurrency(Number(p.totalCost))}</td>
                      <td className={`px-3 py-2 text-right font-semibold ${Number(p.balanceDue) > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>{fmtCurrency(Number(p.balanceDue))}</td>
                      <td className="px-3 py-2 text-right">
                        {Number(p.balanceDue) > 0 ? (
                          <Button variant="secondary" className="py-1 px-2.5 text-xs" onClick={() => { setApTarget(p); setApForm({ amount: Number(p.balanceDue).toFixed(2), reference: '' }); }}>Settle Payable</Button>
                        ) : (
                          <Badge tone="emerald">Settled</Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredAp.length === 0 && <tr><td colSpan={7} className="py-6 text-center text-xs text-slate-400">No open approved/received payables.</td></tr>}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}

      {arTarget && (
        <QuickModal title={`Record Receivable Payment — ${arTarget.invoiceCode}`} onClose={() => setArTarget(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); arMut.mutate(); }}>
            <div className="text-xs text-slate-500">Patient: <strong>{arTarget.patientName}</strong> • Balance Due: <strong>{fmtCurrency(Number(arTarget.balanceDue))}</strong></div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Amount (৳) *</label><Input required type="number" step="0.01" min={0.01} value={arForm.amount} onChange={(e) => setArForm({ ...arForm, amount: e.target.value })} /></div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Method</label><Select value={arForm.method} onChange={(e) => setArForm({ ...arForm, method: e.target.value })}><option value="BANK_TRANSFER">Bank Transfer</option><option value="CARD">Card</option><option value="CASH">Cash</option><option value="INSURANCE">Insurance</option></Select></div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Reference</label><Input value={arForm.reference} onChange={(e) => setArForm({ ...arForm, reference: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={() => setArTarget(null)}>Cancel</Button><Button type="submit" disabled={arMut.isPending}>Save Payment</Button></div>
          </form>
        </QuickModal>
      )}

      {apTarget && (
        <QuickModal title={`Settle Vendor Payable — ${apTarget.poNumber}`} onClose={() => setApTarget(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); apMut.mutate(); }}>
            <div className="text-xs text-slate-500">Supplier: <strong>{apTarget.supplierName}</strong> • Balance Due: <strong>{fmtCurrency(Number(apTarget.balanceDue))}</strong></div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Settlement Amount (৳) *</label><Input required type="number" step="0.01" min={0.01} max={Number(apTarget.balanceDue)} value={apForm.amount} onChange={(e) => setApForm({ ...apForm, amount: e.target.value })} /></div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Payment Reference</label><Input value={apForm.reference} onChange={(e) => setApForm({ ...apForm, reference: e.target.value })} placeholder="WIRE-..." /></div>
            <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={() => setApTarget(null)}>Cancel</Button><Button type="submit" disabled={apMut.isPending}>Settle Payable</Button></div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
