import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, FileDown, Plus, Search, ShieldCheck, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal, downloadAuthFile } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtCurrency, fmtDateOnly, fmtEnum, sortByNameAsc } from '../../lib/utils';

export function InsurancePage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [providerFilter, setProviderFilter] = useState('');

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ invoiceId: '', providerId: '', claimedAmount: '', policyNumber: '', preAuthNumber: '', icd10Code: '', cptCode: '', notes: '' });
  const [decisionClaim, setDecisionClaim] = useState<any | null>(null);
  const [decisionMode, setDecisionMode] = useState<'PARTIAL' | 'REJECTED'>('PARTIAL');
  const [decisionForm, setDecisionForm] = useState({ approvedAmount: '', denialReason: '' });

  const { data: claims = [], isLoading } = useQuery<any[]>({ queryKey: ['insurance-claims'], queryFn: () => apiFetch('/insurance/claims') });
  const { data: providers = [] } = useQuery<any[]>({ queryKey: ['insurance-providers'], queryFn: () => apiFetch('/insurance/providers') });
  const { data: invoices = [] } = useQuery<any[]>({ queryKey: ['invoices'], queryFn: () => apiFetch('/billing/invoices') });

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/insurance/claims', {
        method: 'POST',
        body: JSON.stringify({ ...form, claimedAmount: Number(form.claimedAmount) }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['insurance-claims'] });
      toast.success('Insurance claim submitted');
      setOpen(false);
      setForm({ invoiceId: '', providerId: '', claimedAmount: '', policyNumber: '', preAuthNumber: '', icd10Code: '', cptCode: '', notes: '' });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const statusMut = useMutation({
    mutationFn: (payload: { id: string; status: string; approvedAmount?: number; denialReason?: string }) =>
      apiFetch(`/insurance/claims/${payload.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['insurance-claims'] });
      toast.success('Claim status updated');
      setDecisionClaim(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const kpis = useMemo(() => {
    const claimed = claims.reduce((s, c) => s + Number(c.claimedAmount ?? 0), 0);
    const approved = claims.reduce((s, c) => s + Number(c.approvedAmount ?? 0), 0);
    const pendingCount = claims.filter((c) => ['SUBMITTED', 'UNDER_REVIEW'].includes(c.status)).length;
    const approvedCount = claims.filter((c) => ['APPROVED', 'PAID'].includes(c.status)).length;
    const rejectedCount = claims.filter((c) => ['REJECTED', 'DENIED'].includes(c.status)).length;
    return { total: claims.length, claimed, approved, pendingCount, approvedCount, rejectedCount };
  }, [claims]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return claims
      .filter((c) => {
        if (statusFilter && c.status !== statusFilter) return false;
        if (providerFilter && c.providerId !== providerFilter) return false;
        if (!q) return true;
        return `${c.claimNumber} ${c.invoice?.invoiceCode ?? ''} ${c.provider?.name ?? ''} ${c.invoice?.patient?.firstName ?? ''} ${c.invoice?.patient?.lastName ?? ''} ${c.policyNumber ?? ''} ${c.preAuthNumber ?? ''} ${c.icd10Code ?? ''} ${c.cptCode ?? ''}`.toLowerCase().includes(q);
      })
      .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime() || String(b.claimNumber).localeCompare(String(a.claimNumber)));
  }, [claims, search, statusFilter, providerFilter]);

  const tone = (s: string) =>
    s === 'APPROVED' || s === 'PAID' ? 'emerald' : s === 'REJECTED' || s === 'DENIED' ? 'rose' : s === 'PARTIAL' ? 'teal' : s === 'SUBMITTED' ? 'blue' : 'amber';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Insurance Claims</h1>
          <p className="text-sm text-slate-500">Submit payer claims with ICD-10/CPT coding, pre-auth numbers, partial approvals, and denial tracking.</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button variant="secondary" onClick={() => downloadAuthFile('/api/insurance/export/csv', 'insurance-claims-export.csv')}>
            <FileDown className="h-4 w-4" /> Export CSV
          </Button>
          <Button onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> Submit Claim
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="p-4 flex items-center gap-3"><ShieldCheck className="h-5 w-5 text-blue-600 shrink-0" /><div><p className="text-xs text-slate-500">Total Claimed ({kpis.total})</p><p className="text-xl font-bold">{fmtCurrency(kpis.claimed)}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" /><div><p className="text-xs text-slate-500">Approved ({kpis.approvedCount})</p><p className="text-xl font-bold text-emerald-600">{fmtCurrency(kpis.approved)}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><Clock className="h-5 w-5 text-amber-600 shrink-0" /><div><p className="text-xs text-slate-500">Pending / Review</p><p className="text-xl font-bold text-amber-600">{kpis.pendingCount}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><XCircle className="h-5 w-5 text-rose-600 shrink-0" /><div><p className="text-xs text-slate-500">Rejected / Denied</p><p className="text-xl font-bold text-rose-600">{kpis.rejectedCount}</p></div></Card>
      </div>

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search claim, invoice, policy, ICD-10..." className="pl-8" />
          </div>
          <Select value={providerFilter} onChange={(e) => setProviderFilter(e.target.value)} className="w-44">
            <option value="">All Providers</option>
            {sortByNameAsc(providers, (p: any) => p.name ?? '').map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-40">
            <option value="">All Statuses</option>
            <option value="APPROVED">Approved</option>
            <option value="PARTIAL">Partial</option>
            <option value="REJECTED">Rejected</option>
            <option value="SUBMITTED">Submitted</option>
            <option value="UNDER_REVIEW">Under Review</option>
          </Select>
        </div>

        <div className="overflow-x-auto">
          {isLoading ? <p className="text-sm text-slate-500 py-6 text-center">Loading claims...</p> : (
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900">
                  <th className="px-3 py-2.5">Patient / Provider</th>
                  <th className="px-3 py-2.5">Policy / Pre-Auth</th>
                  <th className="px-3 py-2.5">ICD-10 / CPT</th>
                  <th className="px-3 py-2.5 text-right">Claimed / Approved</th>
                  <th className="px-3 py-2.5">Dates</th>
                  <th className="px-3 py-2.5">Status / Reason</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => {
                  const isApproved = c.status === 'APPROVED' || c.status === 'PAID';
                  return (
                    <tr key={c.id} className="border-b border-slate-100 dark:border-slate-800/70 align-top hover:bg-slate-50/70 dark:hover:bg-slate-900/50">
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="font-medium">{c.invoice?.patient ? `${c.invoice.patient.firstName} ${c.invoice.patient.lastName}` : '—'}</div>
                        <div className="text-xs text-slate-500">{c.provider?.name ?? '—'}</div>
                      </td>
                      <td className="px-3 py-2.5 text-xs whitespace-nowrap">
                        <div>Pol: <span className="font-mono">{c.policyNumber ?? '—'}</span></div>
                        <div className="text-slate-500">PA: <span className="font-mono">{c.preAuthNumber ?? '—'}</span></div>
                      </td>
                      <td className="px-3 py-2.5 text-xs whitespace-nowrap">
                        <div>ICD: <span className="font-mono">{c.icd10Code ?? '—'}</span></div>
                        <div className="text-slate-500">CPT: <span className="font-mono">{c.cptCode ?? '—'}</span></div>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="font-medium">{fmtCurrency(Number(c.claimedAmount))}</div>
                        <div className="text-xs text-emerald-700 dark:text-emerald-400">{c.approvedAmount != null ? fmtCurrency(Number(c.approvedAmount)) : 'Pending'}</div>
                      </td>
                      <td className="px-3 py-2.5 text-xs whitespace-nowrap">
                        <div>Sub: {fmtDateOnly(c.submittedAt)}</div>
                        <div className="text-slate-500">Dec: {c.decisionDate ? fmtDateOnly(c.decisionDate) : '—'}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge tone={tone(c.status)}>{fmtEnum(c.status)}</Badge>
                        {c.denialReason && <div className="text-[11px] text-rose-600 mt-1 max-w-[160px]">{c.denialReason}</div>}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          {!isApproved && c.status !== 'REJECTED' && (
                            <>
                              <Button className="py-1 px-2 text-xs" onClick={() => statusMut.mutate({ id: c.id, status: 'APPROVED', approvedAmount: Number(c.claimedAmount) })}>Approve</Button>
                              <Button variant="secondary" className="py-1 px-2 text-xs" onClick={() => { setDecisionClaim(c); setDecisionMode('PARTIAL'); setDecisionForm({ approvedAmount: String(Math.round(Number(c.claimedAmount) * 0.8)), denialReason: '' }); }}>Partial</Button>
                              <Button variant="secondary" className="py-1 px-2 text-xs border-rose-300 text-rose-700 hover:bg-rose-50" onClick={() => { setDecisionClaim(c); setDecisionMode('REJECTED'); setDecisionForm({ approvedAmount: '0', denialReason: '' }); }}>Reject</Button>
                            </>
                          )}
                          {c.status === 'REJECTED' && (
                            <Button variant="secondary" className="py-1 px-2 text-xs" onClick={() => statusMut.mutate({ id: c.id, status: 'UNDER_REVIEW' })}>Reopen</Button>
                          )}
                          {isApproved && <span className="text-[11px] text-slate-400 px-1">Finalized</span>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center text-sm text-slate-400">No claims match your filters.</td></tr>}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {open && (
        <QuickModal title="Submit Insurance Claim" size="lg" onClose={() => setOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); createMut.mutate(); }}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Invoice *</label>
                <SearchableSelect
                  required
                  value={form.invoiceId}
                  onChange={(val) => {
                    const inv = invoices.find((i: any) => i.id === val);
                    setForm({ ...form, invoiceId: val, claimedAmount: inv ? String(inv.totalAmount) : form.claimedAmount, providerId: inv?.payerId || form.providerId });
                  }}
                  options={invoices
                    .filter((i: any) => i.status !== 'VOID')
                    .map((i: any) => ({
                      value: i.id,
                      label: i.patient ? `${i.patient.firstName} ${i.patient.lastName}` : i.invoiceCode,
                      sublabel: `${fmtCurrency(Number(i.totalAmount))} · ${fmtDateOnly(i.createdAt)}`,
                    }))}
                  placeholder="Select invoice..."
                  searchPlaceholder="Search patient..."
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Insurance Provider *</label>
                <SearchableSelect
                  required
                  value={form.providerId}
                  onChange={(v) => setForm({ ...form, providerId: v })}
                  options={providers.map((p: any) => ({ value: p.id, label: p.name }))}
                  placeholder="Select provider..."
                  searchPlaceholder="Search insurance provider..."
                />
              </div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Claimed Amount (৳) *</label><Input required type="number" step="0.01" min={1} value={form.claimedAmount} onChange={(e) => setForm({ ...form, claimedAmount: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Policy #</label><Input value={form.policyNumber} onChange={(e) => setForm({ ...form, policyNumber: e.target.value })} placeholder="POL-2026-..." /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Pre-Auth #</label><Input value={form.preAuthNumber} onChange={(e) => setForm({ ...form, preAuthNumber: e.target.value })} placeholder="PA-..." /></div>
              <div className="grid grid-cols-2 gap-2">
                <div><label className="block text-xs font-medium text-slate-600 mb-1">ICD-10</label><Input value={form.icd10Code} onChange={(e) => setForm({ ...form, icd10Code: e.target.value })} placeholder="I10" /></div>
                <div><label className="block text-xs font-medium text-slate-600 mb-1">CPT</label><Input value={form.cptCode} onChange={(e) => setForm({ ...form, cptCode: e.target.value })} placeholder="99213" /></div>
              </div>
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Clinical / Billing Notes</label><Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMut.isPending}>Submit Claim</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {decisionClaim && (
        <QuickModal title={decisionMode === 'PARTIAL' ? `Partial Approval — ${decisionClaim.claimNumber}` : `Reject Claim — ${decisionClaim.claimNumber}`} onClose={() => setDecisionClaim(null)}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              statusMut.mutate({
                id: decisionClaim.id,
                status: decisionMode,
                approvedAmount: decisionMode === 'PARTIAL' ? Number(decisionForm.approvedAmount) : 0,
                denialReason: decisionForm.denialReason || undefined,
              });
            }}
          >
            {decisionMode === 'PARTIAL' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Approved Amount (৳) *</label>
                <Input required type="number" step="0.01" min={0} max={Number(decisionClaim.claimedAmount)} value={decisionForm.approvedAmount} onChange={(e) => setDecisionForm({ ...decisionForm, approvedAmount: e.target.value })} />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{decisionMode === 'REJECTED' ? 'Denial Reason *' : 'Adjustment Note'}</label>
              <Input required={decisionMode === 'REJECTED'} value={decisionForm.denialReason} onChange={(e) => setDecisionForm({ ...decisionForm, denialReason: e.target.value })} placeholder="Non-covered service, missing pre-auth..." />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setDecisionClaim(null)}>Cancel</Button>
              <Button type="submit" variant={decisionMode === 'REJECTED' ? 'danger' : 'primary'} disabled={statusMut.isPending}>
                {decisionMode === 'REJECTED' ? 'Confirm Rejection' : 'Save Partial Approval'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
