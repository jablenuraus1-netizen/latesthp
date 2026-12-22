import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Activity, ArrowRight, CheckCircle2, Clock, FileDown, TrendingUp, Wallet } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input } from '../../components/ui/Primitives';
import { downloadCsvFile, fmtCurrency, fmtEnum, fmtPlural } from '../../lib/utils';

export function RcmPage() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const qs = new URLSearchParams();
  if (from) qs.set('from', from);
  if (to) qs.set('to', to);
  const queryStr = qs.toString() ? `?${qs.toString()}` : '';

  const { data, isLoading, refetch } = useQuery<any>({
    queryKey: ['enterprise', 'rcm', from, to],
    queryFn: () => apiFetch(`/enterprise/rcm${queryStr}`),
  });

  const totals = data?.totals ?? {
    totalInvoices: 0,
    totalClaims: 0,
    totalBilled: 0,
    totalCollected: 0,
    totalOutstanding: 0,
    totalClaimed: 0,
    totalApproved: 0,
    daysInAr: 0,
    cleanClaimRate: 100,
    denialRate: 0,
    collectionRate: 0,
  };
  const invoiceBuckets: any[] = data?.invoices ?? [];
  const claimBuckets: any[] = data?.claims ?? [];
  const chargeCapture: any[] = data?.chargeCapture ?? [];
  const arAging: any[] = data?.arAging ?? [];

  const handleExport = () => {
    downloadCsvFile(
      'rcm-summary.csv',
      ['Section', 'Category / Status', 'Item Count', 'Amount / Paid (৳)'],
      [
        ...invoiceBuckets.map((b) => ['Invoices', b.status, b._count, Number(b._sum?.totalAmount ?? 0).toFixed(2)]),
        ...claimBuckets.map((b) => ['Claims', b.status, b._count, Number(b._sum?.claimedAmount ?? 0).toFixed(2)]),
        ...chargeCapture.map((c) => ['Charge Capture', c.category, c.count, Number(c.amount).toFixed(2)]),
        ...arAging.map((a) => ['AR Aging', a.bucket, a.count, Number(a.amount).toFixed(2)]),
      ],
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Revenue Cycle Management (RCM)</h1>
          <p className="text-sm text-slate-500">Charge capture, claims rollup, clean claim metrics, and AR aging buckets.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-36" title="From date" />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-36" title="To date" />
          {(from || to) && <Button variant="ghost" className="text-xs" onClick={() => { setFrom(''); setTo(''); }}>Clear</Button>}
          <Button variant="secondary" onClick={() => refetch()}>Refresh</Button>
          <Button variant="secondary" onClick={handleExport}><FileDown className="h-4 w-4" /> Export CSV</Button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="p-4 flex items-center gap-3"><Wallet className="h-5 w-5 text-emerald-600 shrink-0" /><div><p className="text-xs text-slate-500">Total Billed / Collected</p><p className="text-lg font-bold">{fmtCurrency(totals.totalBilled)}</p><p className="text-xs text-emerald-600">Collected: {fmtCurrency(totals.totalCollected)} ({totals.collectionRate}%)</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><Clock className="h-5 w-5 text-amber-600 shrink-0" /><div><p className="text-xs text-slate-500">Days in AR</p><p className="text-2xl font-bold">{totals.daysInAr}d</p><p className="text-xs text-slate-500">Open AR: {fmtCurrency(totals.totalOutstanding)}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><CheckCircle2 className="h-5 w-5 text-teal-600 shrink-0" /><div><p className="text-xs text-slate-500">Clean Claim Rate</p><p className="text-2xl font-bold text-teal-600">{totals.cleanClaimRate}%</p><p className="text-xs text-slate-500">{fmtPlural(Number(totals.totalClaims ?? 0), 'total claim')}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><Activity className="h-5 w-5 text-rose-600 shrink-0" /><div><p className="text-xs text-slate-500">Denial Rate</p><p className="text-2xl font-bold text-rose-600">{totals.denialRate}%</p><p className="text-xs text-slate-500">Approved: {fmtCurrency(totals.totalApproved)}</p></div></Card>
      </div>

      {isLoading ? (
        <Card className="p-6 text-sm text-slate-500 text-center">Loading revenue cycle analytics...</Card>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h2 className="font-semibold">Invoices by Status</h2>
                  <Badge tone="blue">{totals.totalInvoices}</Badge>
                </div>
                <Link to="/billing" className="text-xs font-medium text-emerald-600 hover:underline inline-flex items-center gap-1">Drill into Invoices <ArrowRight className="h-3.5 w-3.5" /></Link>
              </div>
              <table className="w-full text-sm border-collapse">
                <thead><tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500"><th className="py-2 text-left">Status</th><th className="py-2 text-right">Count</th><th className="py-2 text-right">Billed</th><th className="py-2 text-right">Collected</th></tr></thead>
                <tbody>
                  {invoiceBuckets.map((row) => (
                    <tr key={row.status} className="border-b border-slate-100 dark:border-slate-800/70">
                      <td className="py-2"><Badge tone={row.status === 'PAID' ? 'emerald' : row.status === 'PARTIAL' ? 'amber' : row.status === 'VOID' ? 'neutral' : 'rose'}>{fmtEnum(row.status)}</Badge></td>
                      <td className="py-2 text-right font-mono font-semibold">{row._count}</td>
                      <td className="py-2 text-right">{fmtCurrency(Number(row._sum?.totalAmount ?? 0))}</td>
                      <td className="py-2 text-right text-emerald-700 dark:text-emerald-400">{fmtCurrency(Number(row._sum?.paidAmount ?? 0))}</td>
                    </tr>
                  ))}
                  {invoiceBuckets.length === 0 && <tr><td colSpan={4} className="py-4 text-center text-xs text-slate-400">No invoices in selected range.</td></tr>}
                </tbody>
              </table>
            </Card>

            <Card className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h2 className="font-semibold">Insurance Claims by Status</h2>
                  <Badge tone="indigo">{totals.totalClaims}</Badge>
                </div>
                <Link to="/insurance" className="text-xs font-medium text-emerald-600 hover:underline inline-flex items-center gap-1">Drill into Claims <ArrowRight className="h-3.5 w-3.5" /></Link>
              </div>
              <table className="w-full text-sm border-collapse">
                <thead><tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500"><th className="py-2 text-left">Status</th><th className="py-2 text-right">Count</th><th className="py-2 text-right">Claimed</th><th className="py-2 text-right">Approved</th></tr></thead>
                <tbody>
                  {claimBuckets.map((row) => (
                    <tr key={row.status} className="border-b border-slate-100 dark:border-slate-800/70">
                      <td className="py-2"><Badge tone={row.status === 'APPROVED' || row.status === 'PAID' ? 'emerald' : row.status === 'REJECTED' ? 'rose' : row.status === 'PARTIAL' ? 'teal' : 'amber'}>{fmtEnum(row.status)}</Badge></td>
                      <td className="py-2 text-right font-mono font-semibold">{row._count}</td>
                      <td className="py-2 text-right">{fmtCurrency(Number(row._sum?.claimedAmount ?? 0))}</td>
                      <td className="py-2 text-right text-emerald-700 dark:text-emerald-400">{fmtCurrency(Number(row._sum?.approvedAmount ?? 0))}</td>
                    </tr>
                  ))}
                  {claimBuckets.length === 0 && <tr><td colSpan={4} className="py-4 text-center text-xs text-slate-400">No claims in selected range.</td></tr>}
                </tbody>
              </table>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2"><TrendingUp className="h-4 w-4 text-emerald-600" /><h2 className="font-semibold">AR Aging Buckets</h2></div>
                <Link to="/ar-ap" className="text-xs font-medium text-emerald-600 hover:underline inline-flex items-center gap-1">Open AR / AP Ledger <ArrowRight className="h-3.5 w-3.5" /></Link>
              </div>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={arAging}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v: any) => fmtCurrency(Number(v))} />
                    <Bar dataKey="amount" name="Outstanding (৳)" fill="#059669" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                {arAging.map((b) => (
                  <div key={b.bucket} className="rounded-lg bg-slate-50 dark:bg-slate-900 p-2.5 border border-slate-200 dark:border-slate-800">
                    <p className="text-slate-500">{b.bucket}</p>
                    <p className="font-bold text-sm">{fmtCurrency(Number(b.amount))}</p>
                    <p className="text-[11px] text-slate-400">{fmtPlural(Number(b.count ?? 0), 'invoice')}</p>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-4 space-y-3">
              <div className="flex items-center gap-2">
                <h2 className="font-semibold">Charge Capture Summary</h2>
                <Badge tone="emerald">{fmtPlural(chargeCapture.reduce((s, c) => s + Number(c.count), 0), 'unit')}</Badge>
              </div>
              <table className="w-full text-sm border-collapse">
                <thead><tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500"><th className="py-2 text-left">Service Category</th><th className="py-2 text-right">Units</th><th className="py-2 text-right">Captured Charges</th><th className="py-2 text-right">Share</th></tr></thead>
                <tbody>
                  {chargeCapture.map((c) => {
                    const sumCap = chargeCapture.reduce((s, x) => s + Number(x.amount), 0) || 1;
                    const pct = ((Number(c.amount) / sumCap) * 100).toFixed(1);
                    return (
                      <tr key={c.category} className="border-b border-slate-100 dark:border-slate-800/70">
                        <td className="py-2 font-medium">{fmtEnum(c.category)}</td>
                        <td className="py-2 text-right font-mono">{c.count}</td>
                        <td className="py-2 text-right font-medium">{fmtCurrency(Number(c.amount))}</td>
                        <td className="py-2 text-right text-xs text-slate-500">{pct}%</td>
                      </tr>
                    );
                  })}
                  {chargeCapture.length === 0 && <tr><td colSpan={4} className="py-4 text-center text-xs text-slate-400">No charge capture items yet.</td></tr>}
                </tbody>
              </table>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
