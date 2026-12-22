import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, CheckCircle2, Code2, FileDown, FileJson, FileText, KeyRound, Pencil, Plus, QrCode, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { downloadCsvFile, fmtCurrency, fmtDateOnly, fmtEnum, sortByNameAsc } from '../../lib/utils';

function DeterministicQr({ value }: { value: string }) {
  const size = 21;
  const cells = useMemo(() => {
    let h = 2166136261;
    for (let i = 0; i < value.length; i++) {
      h ^= value.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const grid: boolean[] = [];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const finder =
          (r < 7 && c < 7 && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4))) ||
          (r < 7 && c >= size - 7 && (r === 0 || r === 6 || c === size - 7 || c === size - 1 || (r >= 2 && r <= 4 && c >= size - 5 && c <= size - 3))) ||
          (r >= size - 7 && c < 7 && (r === size - 7 || r === size - 1 || c === 0 || c === 6 || (r >= size - 5 && r <= size - 3 && c >= 2 && c <= 4)));
        if (finder) {
          grid.push(true);
        } else if ((r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8)) {
          grid.push(false);
        } else {
          h = Math.imul(h ^ (r * 31 + c * 17), 16777619);
          grid.push((h >>> 0) % 2 === 0);
        }
      }
    }
    return grid;
  }, [value]);

  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="w-40 h-40 bg-white p-2 rounded-lg border border-slate-200 mx-auto">
      {cells.map((filled, idx) =>
        filled ? <rect key={idx} x={idx % size} y={Math.floor(idx / size)} width={1} height={1} fill="#0f172a" /> : null,
      )}
    </svg>
  );
}

function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function TaxCompliancePage() {
  const qc = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState({ period: '2026-Q4', taxType: 'VAT', amount: '0', status: 'PENDING', dueDate: '', referenceNumber: '' });
  const [qrFiling, setQrFiling] = useState<any | null>(null);
  const [delTarget, setDelTarget] = useState<any | null>(null);

  const { data: filings = [], isLoading } = useQuery<any[]>({ queryKey: ['enterprise', 'tax-compliance'], queryFn: () => apiFetch('/enterprise/tax-compliance') });
  const { data: summary = [] } = useQuery<any[]>({ queryKey: ['tax-summary'], queryFn: () => apiFetch('/enterprise/tax-compliance/summary') });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['enterprise', 'tax-compliance'] });
    qc.invalidateQueries({ queryKey: ['tax-summary'] });
  };

  const saveMut = useMutation({
    mutationFn: () =>
      apiFetch(editing ? `/enterprise/tax-compliance/${editing.id}` : '/enterprise/tax-compliance', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify({ ...form, amount: Number(form.amount) }),
      }),
    onSuccess: () => { invalidate(); toast.success(editing ? 'Tax filing updated' : 'Tax filing created'); setModalOpen(false); setEditing(null); },
    onError: (e: Error) => toast.error(e.message),
  });

  const irnMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/enterprise/tax-compliance/${id}/generate-irn`, { method: 'POST' }),
    onSuccess: () => { invalidate(); toast.success('IRN & UUID generated'); },
    onError: (e: Error) => toast.error(e.message),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/enterprise/tax-compliance/${id}`, { method: 'DELETE' }),
    onSuccess: () => { invalidate(); toast.success('Tax filing deleted'); setDelTarget(null); },
    onError: (e: Error) => toast.error(e.message),
  });

  const exportJson = (f: any) => {
    downloadText(`tax-${f.period}.json`, JSON.stringify({
      referenceNumber: f.referenceNumber,
      period: f.period,
      taxType: f.taxType,
      declaredAmount: f.amount,
      computedInvoiceVat: f.computedVat,
      taxableSales: f.taxableSales,
      status: f.status,
      dueDate: f.dueDate,
      filedAt: f.filedAt,
      irn: f.irn,
      uuid: f.uuid,
    }, null, 2), 'application/json');
  };

  const exportXml = (f: any) => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<EInvoiceTaxReturn>\n  <Reference>${f.referenceNumber ?? ''}</Reference>\n  <Period>${f.period}</Period>\n  <TaxType>${f.taxType}</TaxType>\n  <TaxableSales>${Number(f.taxableSales ?? 0).toFixed(2)}</TaxableSales>\n  <ComputedVAT>${Number(f.computedVat ?? 0).toFixed(2)}</ComputedVAT>\n  <DeclaredAmount>${Number(f.amount).toFixed(2)}</DeclaredAmount>\n  <Status>${f.status}</Status>\n  <DueDate>${fmtDateOnly(f.dueDate)}</DueDate>\n  <IRN>${f.irn ?? ''}</IRN>\n  <UUID>${f.uuid ?? ''}</UUID>\n</EInvoiceTaxReturn>`;
    downloadText(`tax-${f.period}.xml`, xml, 'application/xml');
  };

  const handleExportCsv = () => {
    downloadCsvFile(
      'tax-filings.csv',
      ['Period', 'Tax Type', 'Reference #', 'Declared (৳)', 'Live Invoice VAT (৳)', 'Due Date', 'Filed Date', 'IRN', 'Status'],
      filings.map((f) => [f.period, f.taxType, f.referenceNumber, Number(f.amount).toFixed(2), f.computedVat != null ? Number(f.computedVat).toFixed(2) : '', fmtDateOnly(f.dueDate), f.filedAt ? fmtDateOnly(f.filedAt) : '', f.irn ?? '', f.status]),
    );
  };

  const statusTone = (s: string) => (s === 'PAID' || s === 'FILED' ? 'emerald' : 'amber');
  const totalLiveVat = summary.reduce((s, q) => s + Number(q.collectedTax ?? 0), 0);
  const periodOptions = useMemo(() => {
    const base = ['2025-Q1', '2025-Q2', '2025-Q3', '2025-Q4', '2026-Q1', '2026-Q2', '2026-Q3', '2026-Q4', '2027-Q1', '2027-Q2'];
    const all = new Set<string>([...base, ...summary.map((q: any) => String(q.period)), ...filings.map((f: any) => String(f.period))]);
    if (form.period) all.add(form.period);
    return sortByNameAsc(Array.from(all));
  }, [summary, filings, form.period]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">e-Invoicing &amp; Tax</h1>
          <p className="text-sm text-slate-500">Dynamic quarterly VAT from Billing &amp; Invoices, IRN/UUID generation, QR previews, and XML/JSON exports.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={handleExportCsv}><FileDown className="h-4 w-4" /> Export CSV</Button>
          <Button onClick={() => {
            const latestQ = summary[0];
            setEditing(null);
            setForm({ period: latestQ?.period ?? '2026-Q4', taxType: 'VAT', amount: latestQ ? String(latestQ.collectedTax) : '0', status: 'PENDING', dueDate: '', referenceNumber: '' });
            setModalOpen(true);
          }}><Plus className="h-4 w-4" /> Add Filing</Button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="p-4 flex items-center gap-3"><Banknote className="h-5 w-5 text-emerald-600" /><div><p className="text-xs text-slate-500">Live Invoice VAT Total</p><p className="text-xl font-bold text-emerald-600">{fmtCurrency(totalLiveVat)}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><CheckCircle2 className="h-5 w-5 text-teal-600" /><div><p className="text-xs text-slate-500">Filed / Paid Returns</p><p className="text-xl font-bold">{filings.filter((f) => f.status === 'FILED' || f.status === 'PAID').length}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><KeyRound className="h-5 w-5 text-blue-600" /><div><p className="text-xs text-slate-500">IRN Generated</p><p className="text-xl font-bold">{filings.filter((f) => Boolean(f.irn)).length}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><FileText className="h-5 w-5 text-amber-600" /><div><p className="text-xs text-slate-500">Pending Returns</p><p className="text-xl font-bold text-amber-600">{filings.filter((f) => f.status === 'PENDING').length}</p></div></Card>
      </div>

      {summary.length > 0 && (
        <Card className="p-4 space-y-2">
          <h2 className="text-sm font-semibold">Live Quarterly VAT Calculated from Billing &amp; Invoices</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            {summary.map((q) => (
              <div key={q.period} className="rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3">
                <p className="font-mono font-semibold text-slate-700 dark:text-slate-300">{q.period}</p>
                <p className="text-base font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">{fmtCurrency(Number(q.collectedTax))}</p>
                <p className="text-[11px] text-slate-500">{q.invoiceCount} inv • Sales {fmtCurrency(Number(q.taxableSales))}</p>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card className="p-4 overflow-x-auto">
        {isLoading ? <p className="text-sm text-slate-500 py-6 text-center">Loading tax filings...</p> : (
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900">
                <th className="px-3 py-2.5">Tax Period</th>
                <th className="px-3 py-2.5">Tax Type</th>
                <th className="px-3 py-2.5 text-right">Amount / Live VAT</th>
                <th className="px-3 py-2.5">Due / Filed Date</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filings.map((f) => (
                <tr key={f.id} className="border-b border-slate-100 dark:border-slate-800/70 align-top">
                  <td className="px-3 py-2.5 font-medium text-xs whitespace-nowrap">{f.period}</td>
                  <td className="px-3 py-2.5"><Badge tone="indigo">{fmtEnum(f.taxType)}</Badge></td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap">
                    <div className="font-semibold">{fmtCurrency(Number(f.amount))}</div>
                    {f.computedVat != null && <div className="text-[11px] text-emerald-600">Live: {fmtCurrency(Number(f.computedVat))}</div>}
                  </td>
                  <td className="px-3 py-2.5 text-xs whitespace-nowrap">
                    <div>Due: {fmtDateOnly(f.dueDate)}</div>
                    <div className="text-slate-500">Filed: {f.filedAt ? fmtDateOnly(f.filedAt) : '—'}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={statusTone(f.status)}>{fmtEnum(f.status)}</Badge>
                      {f.irn && <Badge tone="teal">IRN Ready</Badge>}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-right">
                    <div className="inline-flex items-center gap-1">
                      {!f.irn ? (
                        <Button className="py-1 px-2 text-xs" onClick={() => irnMut.mutate(f.id)}><KeyRound className="h-3.5 w-3.5" /> Gen IRN</Button>
                      ) : (
                        <Button variant="secondary" className="py-1 px-2 text-xs" onClick={() => setQrFiling(f)}><QrCode className="h-3.5 w-3.5" /> QR</Button>
                      )}
                      <Button variant="secondary" className="py-1 px-1.5 text-xs" onClick={() => exportXml(f)} title="Export XML"><Code2 className="h-3.5 w-3.5" /></Button>
                      <Button variant="secondary" className="py-1 px-1.5 text-xs" onClick={() => exportJson(f)} title="Export JSON"><FileJson className="h-3.5 w-3.5" /></Button>
                      <Button variant="ghost" className="py-1 px-1.5" onClick={() => { setEditing(f); setForm({ period: f.period, taxType: f.taxType, amount: String(f.amount), status: f.status, dueDate: f.dueDate ? String(f.dueDate).slice(0, 10) : '', referenceNumber: f.referenceNumber ?? '' }); setModalOpen(true); }}><Pencil className="h-3.5 w-3.5" /></Button>
                      <Button variant="ghost" className="py-1 px-1.5 text-rose-600" onClick={() => setDelTarget(f)}><Trash2 className="h-3.5 w-3.5" /></Button>
                    </div>
                  </td>
                </tr>
              ))}
              {filings.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-sm text-slate-400">No tax filings found.</td></tr>}
            </tbody>
          </table>
        )}
      </Card>

      {modalOpen && (
        <QuickModal title={editing ? `Edit Tax Filing — ${editing.period}` : 'New Tax Filing'} onClose={() => setModalOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Period *</label>
                <Select required value={form.period} onChange={(e) => setForm({ ...form, period: e.target.value })}>
                  {periodOptions.map((p) => <option key={p} value={p}>{p}</option>)}
                </Select>
              </div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Tax Type</label><Select value={form.taxType} onChange={(e) => setForm({ ...form, taxType: e.target.value })}><option value="GST">GST</option><option value="VAT">VAT</option></Select></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Amount (৳) *</label><Input required type="number" step="0.01" min={0} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Status</label><Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option value="FILED">Filed</option><option value="PAID">Paid</option><option value="PENDING">Pending</option></Select></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Due Date</label><Input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Reference #</label><Input value={form.referenceNumber} onChange={(e) => setForm({ ...form, referenceNumber: e.target.value })} /></div>
            </div>
            <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button><Button type="submit" disabled={saveMut.isPending}>{editing ? 'Save Changes' : 'Create Filing'}</Button></div>
          </form>
        </QuickModal>
      )}

      {qrFiling && (
        <QuickModal title={`e-Invoice QR Preview — ${qrFiling.period}`} onClose={() => setQrFiling(null)}>
          <div className="space-y-3 text-center">
            <DeterministicQr value={`${qrFiling.irn}:${qrFiling.uuid}:${qrFiling.amount}`} />
            <div className="text-xs text-left bg-slate-50 dark:bg-slate-900 rounded-lg p-3 space-y-1 font-mono break-all">
              <div><span className="text-slate-500">IRN:</span> {qrFiling.irn}</div>
              <div><span className="text-slate-500">UUID:</span> {qrFiling.uuid}</div>
              <div><span className="text-slate-500">Amount:</span> {fmtCurrency(Number(qrFiling.amount))}</div>
            </div>
            <div className="flex justify-center gap-2">
              <Button variant="secondary" onClick={() => exportXml(qrFiling)}><Code2 className="h-4 w-4" /> Download XML</Button>
              <Button variant="secondary" onClick={() => exportJson(qrFiling)}><FileJson className="h-4 w-4" /> Download JSON</Button>
            </div>
          </div>
        </QuickModal>
      )}

      {delTarget && (
        <QuickModal title="Delete Tax Filing" onClose={() => setDelTarget(null)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">Delete the <strong>{delTarget.period}</strong> {delTarget.taxType} filing?</p>
          <div className="flex justify-end gap-2 pt-4"><Button variant="secondary" onClick={() => setDelTarget(null)}>Cancel</Button><Button variant="danger" onClick={() => delMut.mutate(delTarget.id)}>Delete</Button></div>
        </QuickModal>
      )}
    </div>
  );
}
