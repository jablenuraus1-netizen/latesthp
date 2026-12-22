import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, CheckCircle2, CreditCard, Eye, FileCheck, FileDown, Pencil, Plus, Receipt, Search, Trash2, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal, downloadAuthFile } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtCurrency, fmtDateOnly, fmtDoctorName, fmtEnum, getDoctorVisitFee, sortByNameAsc } from '../../lib/utils';
import { useLanguage } from '../../i18n/LanguageContext';

type LineItem = { description: string; category: string; quantity: number; unitPrice: number };

const PAGE_SIZE = 10;

export function BillingPage() {
  const qc = useQueryClient();
  const { t, tn, isBn } = useLanguage();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState<'date_desc' | 'date_asc' | 'total_desc' | 'balance_desc'>('date_desc');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [patientId, setPatientId] = useState('');
  const [payerId, setPayerId] = useState('');
  const [issueDate, setIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
  const [taxRate, setTaxRate] = useState(5);
  const [taxExempt, setTaxExempt] = useState(false);
  const [discountType, setDiscountType] = useState<'FIXED' | 'PERCENT'>('FIXED');
  const [discountValue, setDiscountValue] = useState(0);
  const [notes, setNotes] = useState('');
  const [consultDoctorId, setConsultDoctorId] = useState('');
  const [consultVisitType, setConsultVisitType] = useState<'OPD' | 'FOLLOW_UP'>('OPD');
  const [lines, setLines] = useState<LineItem[]>([{ description: '', category: 'CONSULTATION', quantity: 1, unitPrice: 1000 }]);

  const [viewInv, setViewInv] = useState<any | null>(null);
  const [voidInv, setVoidInv] = useState<any | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [payInv, setPayInv] = useState<any | null>(null);
  const [payForm, setPayForm] = useState({ amount: '', method: 'CARD', reference: '', notes: '' });

  const { data: invoices = [], isLoading } = useQuery<any[]>({ queryKey: ['invoices'], queryFn: () => apiFetch('/billing/invoices') });
  const { data: patients = [] } = useQuery<any[]>({
    queryKey: ['patients-min'],
    queryFn: async () => {
      const r = await apiFetch<any>('/patients?limit=150');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });
  const { data: employees = [] } = useQuery<any[]>({
    queryKey: ['employees-min'],
    queryFn: async () => {
      const r = await apiFetch<any>('/employees?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });
  const { data: providers = [] } = useQuery<any[]>({ queryKey: ['insurance-providers'], queryFn: () => apiFetch('/insurance/providers') });

  const sortedPatients = useMemo(
    () => sortByNameAsc(patients, (p: any) => `${p.firstName ?? ''} ${p.lastName ?? ''}`),
    [patients],
  );
  const sortedProviders = useMemo(
    () => sortByNameAsc(providers, (p: any) => p.name ?? ''),
    [providers],
  );
  const sortedDoctors = useMemo(() => {
    const matched = employees.filter((e: any) => {
      const deptName = String(e.department?.name ?? '');
      if (/administration|hr|human resource|finance|billing|it\b/i.test(deptName)) return false;
      return (
        /doctor|dr\.|physician|surgeon|consultant|cardiolog|neurolog|pediatr|orthop|gynecol|dermat|radiolog|anesthes|oncolog|pulmon|gastro/i.test(
          `${e.designation ?? ''} ${e.specialization ?? ''}`,
        ) || /^dr\.?\s/i.test(String(e.firstName ?? ''))
      );
    });
    return sortByNameAsc(matched.length > 0 ? matched : employees, (d: any) => fmtDoctorName(d));
  }, [employees]);

  const applyDoctorConsultationFee = (docId: string, visitType: 'OPD' | 'FOLLOW_UP') => {
    setConsultDoctorId(docId);
    setConsultVisitType(visitType);
    const doc = sortedDoctors.find((d: any) => d.id === docId);
    if (!doc) return;
    const fee = getDoctorVisitFee(doc, visitType);
    const label = visitType === 'FOLLOW_UP' ? 'Follow-up Consultation' : 'Consultation';
    const desc = `${label} — ${fmtDoctorName(doc)}${doc.specialization ? ` (${doc.specialization})` : ''}`;
    setLines((prev) => {
      const idx = prev.findIndex((it) => it.category === 'CONSULTATION');
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], description: desc, category: 'CONSULTATION', unitPrice: fee || next[idx].unitPrice };
        return next;
      }
      return [{ description: desc, category: 'CONSULTATION', quantity: 1, unitPrice: fee || 1000 }, ...prev];
    });
  };

  const subtotal = lines.reduce((s, it) => s + Number(it.quantity || 0) * Number(it.unitPrice || 0), 0);
  const discountAmount = Math.min(subtotal, discountType === 'PERCENT' ? subtotal * (Math.max(0, Math.min(100, discountValue)) / 100) : Math.max(0, discountValue));
  const taxableBase = Math.max(0, subtotal - discountAmount);
  const tax = taxExempt ? 0 : Math.round(taxableBase * (Math.max(0, taxRate) / 100) * 100) / 100;
  const total = Math.max(0, Math.round((taxableBase + tax) * 100) / 100);

  const openCreate = () => {
    setEditing(null);
    setPatientId('');
    setPayerId('');
    setConsultDoctorId('');
    setConsultVisitType('OPD');
    setIssueDate(new Date().toISOString().slice(0, 10));
    setDueDate(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
    setTaxRate(5);
    setTaxExempt(false);
    setDiscountType('FIXED');
    setDiscountValue(0);
    setNotes('');
    setLines([{ description: '', category: 'CONSULTATION', quantity: 1, unitPrice: 1000 }]);
    setModalOpen(true);
  };

  const openEdit = (inv: any) => {
    setEditing(inv);
    setPatientId(inv.patientId);
    setPayerId(inv.payerId ?? '');
    setIssueDate((inv.issueDate ?? inv.createdAt).slice(0, 10));
    setDueDate((inv.dueDate ?? inv.createdAt).slice(0, 10));
    setTaxRate(Number(inv.taxRate ?? 5));
    setTaxExempt(Boolean(inv.taxExempt));
    setDiscountType(inv.discountType === 'PERCENT' ? 'PERCENT' : 'FIXED');
    setDiscountValue(Number(inv.discountValue ?? inv.discount ?? 0));
    setNotes(inv.notes ?? '');
    setLines(
      (inv.items ?? []).length > 0
        ? inv.items.map((it: any) => ({ description: it.description, category: it.category, quantity: it.quantity, unitPrice: it.unitPrice }))
        : [{ description: '', category: 'CONSULTATION', quantity: 1, unitPrice: 100 }],
    );
    setModalOpen(true);
  };

  const saveMut = useMutation({
    mutationFn: () =>
      apiFetch(editing ? `/billing/invoices/${editing.id}` : '/billing/invoices', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify({
          patientId,
          payerId: payerId || null,
          issueDate,
          dueDate,
          taxRate: Number(taxRate),
          taxExempt,
          discountType,
          discountValue: Number(discountValue),
          discount: discountAmount,
          notes,
          items: lines,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['enterprise', 'rcm'] });
      toast.success(t(editing ? 'Invoice updated' : 'Invoice created'));
      setModalOpen(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const voidMut = useMutation({
    mutationFn: () => apiFetch(`/billing/invoices/${voidInv.id}/void`, { method: 'PATCH', body: JSON.stringify({ reason: voidReason }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['invoices'] });
      toast.success(t('Invoice voided'));
      setVoidInv(null);
      setVoidReason('');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const payMut = useMutation({
    mutationFn: () =>
      apiFetch('/payments', {
        method: 'POST',
        body: JSON.stringify({
          invoiceId: payInv.id,
          amount: Number(payForm.amount),
          method: payForm.method,
          reference: payForm.reference || undefined,
          notes: payForm.notes || undefined,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['payments'] });
      toast.success(t('Payment recorded'));
      setPayInv(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const kpis = useMemo(() => {
    const active = invoices.filter((i) => i.status !== 'VOID');
    const totalBilled = active.reduce((s, i) => s + Number(i.totalAmount ?? 0), 0);
    const grossCollected = active.reduce((s, i) => s + Number(i.grossPaid ?? i.paidAmount ?? 0), 0);
    const refunded = active.reduce((s, i) => s + Number(i.refundedAmount ?? 0), 0);
    const netCollected = active.reduce((s, i) => s + Number(i.paidAmount ?? 0), 0);
    const outstanding = active.reduce((s, i) => s + Math.max(0, Number(i.totalAmount ?? 0) - Number(i.paidAmount ?? 0)), 0);
    const paidCount = active.filter((i) => i.status === 'PAID').length;
    return { totalBilled, grossCollected, refunded, netCollected, outstanding, paidCount, totalCount: active.length };
  }, [invoices]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = invoices.filter((inv) => {
      if (statusFilter && inv.status !== statusFilter) return false;
      if (!q) return true;
      return `${inv.invoiceCode} ${inv.patient?.firstName ?? ''} ${inv.patient?.lastName ?? ''} ${inv.patient?.patientCode ?? ''} ${inv.payerName ?? ''}`.toLowerCase().includes(q);
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'date_asc') return new Date(a.issueDate ?? a.createdAt).getTime() - new Date(b.issueDate ?? b.createdAt).getTime();
      if (sortBy === 'total_desc') return Number(b.totalAmount) - Number(a.totalAmount);
      if (sortBy === 'balance_desc') return Number(b.balanceDue ?? 0) - Number(a.balanceDue ?? 0);
      return new Date(b.issueDate ?? b.createdAt).getTime() - new Date(a.issueDate ?? a.createdAt).getTime();
    });
  }, [invoices, search, statusFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const tone = (s: string) =>
    s === 'PAID' ? 'emerald' : s === 'PARTIAL' ? 'amber' : s === 'VOID' ? 'neutral' : 'rose';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Billing &amp; Invoices</h1>
          <p className="text-sm text-slate-500">Create itemized invoices with configurable tax, discounts, payer linkage, and PDF exports.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => downloadAuthFile('/api/billing/export/csv', 'invoices-export.csv')}>
            <FileDown className="h-4 w-4" /> Export CSV
          </Button>
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> Create Invoice
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="p-4 flex items-center gap-3"><Receipt className="h-5 w-5 text-blue-600 shrink-0" /><div><p className="text-xs text-slate-500">Total Billed</p><p className="text-xl font-bold tabular-nums">{fmtCurrency(kpis.totalBilled)}</p></div></Card>
        <Card className="p-4 flex items-center gap-3">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs text-slate-500">Net Collected (after refunds)</p>
            <p className="text-xl font-bold text-emerald-600 tabular-nums">{fmtCurrency(kpis.netCollected)}</p>
            {kpis.refunded > 0 && (
              <p className="text-[11px] text-slate-500 tabular-nums">Gross {fmtCurrency(kpis.grossCollected)} · -{fmtCurrency(kpis.refunded)} ref.</p>
            )}
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-3"><Wallet className="h-5 w-5 text-rose-600 shrink-0" /><div><p className="text-xs text-slate-500">Outstanding</p><p className="text-xl font-bold text-rose-600 tabular-nums">{fmtCurrency(kpis.outstanding)}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><FileCheck className="h-5 w-5 text-indigo-600 shrink-0" /><div><p className="text-xs text-slate-500">{t('Paid Invoices')}</p><p className="text-xl font-bold tabular-nums">{tn(kpis.paidCount)} / {tn(kpis.totalCount)}</p></div></Card>
      </div>

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search invoice, patient, payer..." className="pl-8" />
          </div>
          <Select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="w-36">
            <option value="">All Statuses</option>
            <option value="UNPAID">Unpaid</option>
            <option value="PARTIAL">Partial</option>
            <option value="PAID">Paid</option>
            <option value="OVERDUE">Overdue</option>
            <option value="VOID">Void</option>
          </Select>
          <Select value={sortBy} onChange={(e) => setSortBy(e.target.value as any)} className="w-44">
            <option value="date_desc">Sort: Newest First</option>
            <option value="date_asc">Sort: Oldest First</option>
            <option value="total_desc">Sort: Highest Total</option>
            <option value="balance_desc">Sort: Highest Balance</option>
          </Select>
        </div>

        <div className="overflow-x-auto">
          {isLoading ? (
            <p className="text-sm text-slate-500 py-6 text-center">Loading invoices...</p>
          ) : (
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900">
                  <th className="px-2.5 py-2.5 whitespace-nowrap">Invoice #</th>
                  <th className="px-2.5 py-2.5">Patient / Payer</th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap">Issue Date</th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap">Due Date</th>
                  <th className="px-2.5 py-2.5 text-right whitespace-nowrap">Total</th>
                  <th className="px-2.5 py-2.5 text-right whitespace-nowrap">Net Paid</th>
                  <th className="px-2.5 py-2.5 text-right whitespace-nowrap">Balance Due</th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap">Status</th>
                  <th className="px-2.5 py-2.5 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody>
                {paged.map((inv) => {
                  const bal = inv.status === 'VOID' ? 0 : Math.max(0, Number(inv.totalAmount) - Number(inv.paidAmount));
                  const refunded = Number(inv.refundedAmount ?? 0);
                  return (
                    <tr key={inv.id} className="border-b border-slate-100 dark:border-slate-800/70 hover:bg-slate-50/70 dark:hover:bg-slate-900/50">
                      <td className="px-2.5 py-2.5 font-mono text-xs font-semibold whitespace-nowrap text-slate-700 dark:text-slate-200">
                        {inv.invoiceCode}
                      </td>
                      <td className="px-2.5 py-2.5">
                        <div className="font-medium whitespace-nowrap">{inv.patient ? `${inv.patient.firstName} ${inv.patient.lastName}` : '—'}</div>
                        <div className="text-xs text-slate-500">{inv.payerName ?? 'Self-Pay'}</div>
                      </td>
                      <td className="px-2.5 py-2.5 text-xs whitespace-nowrap">{fmtDateOnly(inv.issueDate ?? inv.createdAt)}</td>
                      <td className="px-2.5 py-2.5 text-xs whitespace-nowrap">{fmtDateOnly(inv.dueDate)}</td>
                      <td className="px-2.5 py-2.5 text-right font-medium tabular-nums whitespace-nowrap">{fmtCurrency(Number(inv.totalAmount))}</td>
                      <td className="px-2.5 py-2.5 text-right tabular-nums whitespace-nowrap">
                        <div className="text-emerald-700 dark:text-emerald-400 font-medium">{fmtCurrency(Number(inv.paidAmount))}</div>
                        {refunded > 0 && (
                          <div className="text-[11px] text-rose-600">-{fmtCurrency(refunded)} ref.</div>
                        )}
                      </td>
                      <td className={`px-2.5 py-2.5 text-right font-semibold tabular-nums whitespace-nowrap ${bal > 0 ? 'text-rose-600' : 'text-slate-500'}`}>{fmtCurrency(bal)}</td>
                      <td className="px-2.5 py-2.5 whitespace-nowrap"><Badge tone={tone(inv.status)}>{fmtEnum(inv.status)}</Badge></td>
                      <td className="px-2.5 py-2.5 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button variant="ghost" className="py-1 px-1.5" onClick={() => setViewInv(inv)} title="View invoice"><Eye className="h-3.5 w-3.5" /></Button>
                          {inv.status !== 'VOID' && (
                            <>
                              <Button variant="ghost" className="py-1 px-1.5" onClick={() => openEdit(inv)} title="Edit invoice"><Pencil className="h-3.5 w-3.5" /></Button>
                              {bal > 0 && (
                                <Button className="py-1 px-2 text-xs" onClick={() => { setPayInv(inv); setPayForm({ amount: bal.toFixed(2), method: 'CARD', reference: '', notes: '' }); }} title="Record payment">
                                  <CreditCard className="h-3.5 w-3.5" /> Pay
                                </Button>
                              )}
                              <Button variant="ghost" className="py-1 px-1.5 text-rose-600" onClick={() => { setVoidInv(inv); setVoidReason(''); }} title="Void invoice"><Ban className="h-3.5 w-3.5" /></Button>
                            </>
                          )}
                          <Button variant="secondary" className="py-1 px-2 text-xs" onClick={() => downloadAuthFile(`/api/billing/invoices/${inv.id}/pdf`, `invoice-${inv.invoiceCode}.pdf`)}>
                            PDF
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {paged.length === 0 && <tr><td colSpan={9} className="px-3 py-8 text-center text-sm text-slate-400">No invoices match your filters.</td></tr>}
              </tbody>
            </table>
          )}
        </div>

        <div className="flex items-center justify-between pt-2 text-xs text-slate-500">
          <span>{t(`Showing ${paged.length} of ${filtered.length} ${filtered.length === 1 ? 'invoice' : 'invoices'}`)}</span>
          <div className="flex items-center gap-2">
            <Button variant="secondary" className="py-1 px-2.5 text-xs" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>{t('Prev')}</Button>
            <span>{t(`Page ${safePage} of ${totalPages}`)}</span>
            <Button variant="secondary" className="py-1 px-2.5 text-xs" disabled={safePage >= totalPages} onClick={() => setPage(safePage + 1)}>{t('Next')}</Button>
          </div>
        </div>
      </Card>

      {modalOpen && (
        <QuickModal title={editing ? `Edit Invoice — ${editing.invoiceCode}` : 'Create Invoice'} size="xl" onClose={() => setModalOpen(false)}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Patient *</label>
                <SearchableSelect
                  required
                  value={patientId}
                  onChange={setPatientId}
                  placeholder="Select patient..."
                  searchPlaceholder="Search patient name or phone..."
                  options={sortedPatients.map((p: any) => ({
                    value: p.id,
                    label: `${p.firstName} ${p.lastName}`,
                    sublabel: p.phone || undefined,
                  }))}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Insurance / Payer</label>
                <Select value={payerId} onChange={(e) => setPayerId(e.target.value)}>
                  <option value="">Self-Pay</option>
                  {sortedProviders.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Issue Date *</label>
                <Input required type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Due Date *</label>
                <Input required type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20 p-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Consulting Doctor (Auto-fill Visit Fee)
                </label>
                <SearchableSelect
                  value={consultDoctorId}
                  onChange={(docId) => applyDoctorConsultationFee(docId, consultVisitType)}
                  placeholder="Select doctor to auto-fill consultation fee..."
                  searchPlaceholder="Search doctor or specialty..."
                  options={sortedDoctors.map((d: any) => ({
                    value: d.id,
                    label: fmtDoctorName(d),
                    sublabel: `${d.specialization ?? d.designation ?? ''}${Number(d.consultationFee ?? 0) > 0 ? ` · ${fmtCurrency(getDoctorVisitFee(d, consultVisitType), 0)}` : ''}`,
                  }))}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Visit Type</label>
                <Select
                  value={consultVisitType}
                  onChange={(e) => {
                    const nextType = e.target.value as 'OPD' | 'FOLLOW_UP';
                    setConsultVisitType(nextType);
                    if (consultDoctorId) applyDoctorConsultationFee(consultDoctorId, nextType);
                  }}
                >
                  <option value="OPD">Initial Consultation</option>
                  <option value="FOLLOW_UP">Follow-Up Visit</option>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold uppercase text-slate-500">Line Items</label>
                <Button type="button" variant="secondary" className="py-1 px-2.5 text-xs" onClick={() => setLines([...lines, { description: '', category: 'PROCEDURE', quantity: 1, unitPrice: 500 }])}>+ Add Item</Button>
              </div>
              <div className="grid grid-cols-12 gap-2 px-1 text-[11px] font-semibold uppercase text-slate-500">
                <span className="col-span-5">Description</span>
                <span className="col-span-2">Category</span>
                <span className="col-span-1">Qty</span>
                <span className="col-span-2">Unit Price (৳)</span>
                <span className="col-span-1 text-right">Line</span>
                <span className="col-span-1"></span>
              </div>
              {lines.map((it, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <Input required placeholder="Service description" value={it.description} onChange={(e) => { const n = [...lines]; n[idx] = { ...it, description: e.target.value }; setLines(n); }} className="col-span-5 py-1.5 text-xs" />
                  <Select value={it.category} onChange={(e) => { const n = [...lines]; n[idx] = { ...it, category: e.target.value }; setLines(n); }} className="col-span-2 py-1.5 text-xs">
                    <option value="CONSULTATION">Consult</option>
                    <option value="LAB">Lab</option>
                    <option value="RADIOLOGY">Radiology</option>
                    <option value="PHARMACY">Pharmacy</option>
                    <option value="PROCEDURE">Procedure</option>
                    <option value="BED">Inpatient Bed</option>
                    <option value="SURGERY">Surgery</option>
                  </Select>
                  <Input type="number" min={1} value={it.quantity} onChange={(e) => { const n = [...lines]; n[idx] = { ...it, quantity: Number(e.target.value) }; setLines(n); }} className="col-span-1 py-1.5 text-xs" />
                  <Input type="number" min={0} step="0.01" value={it.unitPrice} onChange={(e) => { const n = [...lines]; n[idx] = { ...it, unitPrice: Number(e.target.value) }; setLines(n); }} className="col-span-2 py-1.5 text-xs" />
                  <div className="col-span-1 text-right text-xs font-medium">{fmtCurrency(it.quantity * it.unitPrice)}</div>
                  <button type="button" disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, i) => i !== idx))} className="col-span-1 text-rose-500 disabled:opacity-30"><Trash2 className="h-3.5 w-3.5 mx-auto" /></button>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Discount Type &amp; Value</label>
                <div className="flex gap-1.5">
                  <Select value={discountType} onChange={(e) => setDiscountType(e.target.value as 'FIXED' | 'PERCENT')} className="w-24">
                    <option value="FIXED">৳</option>
                    <option value="PERCENT">%</option>
                  </Select>
                  <Input type="number" min={0} step="0.01" max={discountType === 'PERCENT' ? 100 : undefined} value={discountValue} onChange={(e) => setDiscountValue(Number(e.target.value))} />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Tax Rate (%)</label>
                <Input type="number" min={0} max={50} step="0.5" disabled={taxExempt} value={taxExempt ? 0 : taxRate} onChange={(e) => setTaxRate(Number(e.target.value))} />
              </div>
              <label className="flex items-center gap-2 text-xs font-medium pb-2.5 cursor-pointer">
                <input type="checkbox" checked={taxExempt} onChange={(e) => setTaxExempt(e.target.checked)} className="accent-emerald-600" />
                Tax-Exempt Invoice
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Notes / Payment Terms</label>
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional invoice notes..." />
            </div>

            <div className="bg-slate-50 dark:bg-slate-900 rounded-lg p-3.5 text-xs space-y-1 border border-slate-200 dark:border-slate-800">
              <div className="flex justify-between"><span>{t('Subtotal')}</span><span>{fmtCurrency(subtotal)}</span></div>
              <div className="flex justify-between text-rose-600"><span>{t('Discount')} ({discountType === 'PERCENT' ? `${tn(discountValue)}%` : (isBn ? 'নির্দিষ্ট' : 'Fixed')})</span><span>-{fmtCurrency(discountAmount)}</span></div>
              <div className="flex justify-between"><span>{isBn ? 'কর' : 'Tax'} ({taxExempt ? (isBn ? 'করমুক্ত' : 'Exempt') : `${tn(taxRate)}%`})</span><span>{fmtCurrency(tax)}</span></div>
              <div className="flex justify-between font-bold text-sm pt-1.5 border-t border-slate-200 dark:border-slate-700"><span>{t('Total Invoice Amount')}</span><span>{fmtCurrency(total)}</span></div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMut.isPending}>{saveMut.isPending ? 'Saving...' : editing ? 'Save Changes' : 'Create Invoice'}</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {viewInv && (
        <QuickModal title={`Invoice Details — ${viewInv.invoiceCode}`} size="lg" onClose={() => setViewInv(null)}>
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="bg-slate-50 dark:bg-slate-900 p-2.5 rounded-lg"><p className="text-slate-500">Patient</p><p className="font-semibold">{viewInv.patient?.firstName} {viewInv.patient?.lastName}</p></div>
              <div className="bg-slate-50 dark:bg-slate-900 p-2.5 rounded-lg"><p className="text-slate-500">Payer</p><p className="font-semibold">{viewInv.payerName ?? 'Self-Pay'}</p></div>
              <div className="bg-slate-50 dark:bg-slate-900 p-2.5 rounded-lg"><p className="text-slate-500">Issue / Due</p><p className="font-semibold">{fmtDateOnly(viewInv.issueDate)} → {fmtDateOnly(viewInv.dueDate)}</p></div>
              <div className="bg-slate-50 dark:bg-slate-900 p-2.5 rounded-lg"><p className="text-slate-500">Status</p><Badge tone={tone(viewInv.status)}>{fmtEnum(viewInv.status)}</Badge></div>
            </div>
            <table className="w-full text-xs border-collapse">
              <thead><tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500"><th className="py-2 text-left">Description</th><th className="py-2 text-left">Category</th><th className="py-2 text-right">Qty</th><th className="py-2 text-right">Unit Price</th><th className="py-2 text-right">Total</th></tr></thead>
              <tbody>
                {(viewInv.items ?? []).map((it: any) => (
                  <tr key={it.id} className="border-b border-slate-100 dark:border-slate-800">
                    <td className="py-2 font-medium">{it.description}</td>
                    <td className="py-2">{fmtEnum(it.category)}</td>
                    <td className="py-2 text-right tabular-nums">{tn(it.quantity)}</td>
                    <td className="py-2 text-right">{fmtCurrency(Number(it.unitPrice))}</td>
                    <td className="py-2 text-right font-semibold">{fmtCurrency(Number(it.totalPrice))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="text-xs space-y-1 bg-slate-50 dark:bg-slate-900 rounded-lg p-3">
              <div className="flex justify-between"><span>{t('Subtotal')}</span><span>{fmtCurrency(Number(viewInv.subtotal))}</span></div>
              <div className="flex justify-between"><span>{t('Discount')}</span><span>-{fmtCurrency(Number(viewInv.discount))}</span></div>
              <div className="flex justify-between"><span>{isBn ? 'কর' : 'Tax'} ({viewInv.taxExempt ? (isBn ? 'করমুক্ত' : 'Exempt') : `${tn(viewInv.taxRate)}%`})</span><span>{fmtCurrency(Number(viewInv.taxAmount))}</span></div>
              <div className="flex justify-between font-bold text-sm pt-1 border-t border-slate-200 dark:border-slate-700"><span>{t('Total / Paid / Balance Due')}</span><span>{fmtCurrency(Number(viewInv.totalAmount))} / {fmtCurrency(Number(viewInv.paidAmount))} / {fmtCurrency(Number(viewInv.balanceDue))}</span></div>
            </div>
            {viewInv.notes && <p className="text-xs text-slate-600 dark:text-slate-400"><strong>{t('Notes')}:</strong> {viewInv.notes}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => downloadAuthFile(`/api/billing/invoices/${viewInv.id}/pdf`, `invoice-${viewInv.invoiceCode}.pdf`)}><FileDown className="h-4 w-4" /> Download PDF</Button>
              <Button onClick={() => setViewInv(null)}>Close</Button>
            </div>
          </div>
        </QuickModal>
      )}

      {payInv && (
        <QuickModal title={`Record Payment — ${payInv.invoiceCode}`} onClose={() => setPayInv(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); payMut.mutate(); }}>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-900 p-2.5 text-xs flex justify-between">
              <span>Remaining Balance Due</span>
              <strong className="text-rose-600">{fmtCurrency(Math.max(0, Number(payInv.totalAmount) - Number(payInv.paidAmount)))}</strong>
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Amount (৳) *</label><Input required type="number" step="0.01" min={0.01} value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} /></div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Method</label><Select value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}><option value="CARD">Card</option><option value="CASH">Cash</option><option value="BANK_TRANSFER">Bank Transfer</option><option value="MOBILE_WALLET">Mobile Wallet</option><option value="INSURANCE">Insurance</option></Select></div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Reference</label><Input value={payForm.reference} onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })} /></div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Notes</label><Input value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setPayInv(null)}>Cancel</Button>
              <Button type="submit" disabled={payMut.isPending}>Save Payment</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {voidInv && (
        <QuickModal title={`Void Invoice — ${voidInv.invoiceCode}`} onClose={() => setVoidInv(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); voidMut.mutate(); }}>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {isBn ? (
                <>
                  <strong>{voidInv.invoiceCode}</strong> বাতিল (ভয়েড) করলে এটি বকেয়া তালিকা থেকে সরে যাবে। এটি পূর্বাবস্থায় ফেরানো যাবে না।
                </>
              ) : (
                <>
                  Voiding <strong>{voidInv.invoiceCode}</strong> removes it from open receivables. This cannot be undone.
                </>
              )}
            </p>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Reason for Void *</label><Input required value={voidReason} onChange={(e) => setVoidReason(e.target.value)} placeholder="Duplicate invoice, billing error..." /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setVoidInv(null)}>Cancel</Button>
              <Button type="submit" variant="danger" disabled={voidMut.isPending}>Void Invoice</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
