import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, CheckCircle2, Clock, Eye, FileDown, FileText, Pencil, Plus, Search, Trash2, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select, Skeleton } from '../../components/ui/Primitives';
import { QuickModal, downloadAuthFile } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtCurrency, fmtDateOnly, fmtEnum } from '../../lib/utils';

type PoLine = { medicineId: string; quantity: number; unitCost: number };
const EMPTY_SUP = { name: '', contact: '', email: '', phone: '', address: '', rating: '4.5' };

export function SuppliersPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'pos' | 'suppliers'>('pos');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [supModal, setSupModal] = useState(false);
  const [editSup, setEditSup] = useState<any | null>(null);
  const [supForm, setSupForm] = useState(EMPTY_SUP);
  const [delSup, setDelSup] = useState<any | null>(null);

  const [poModal, setPoModal] = useState(false);
  const [editPo, setEditPo] = useState<any | null>(null);
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poExpectedDate, setPoExpectedDate] = useState('');
  const [poNotes, setPoNotes] = useState('');
  const [poLines, setPoLines] = useState<PoLine[]>([{ medicineId: '', quantity: 50, unitCost: 2.5 }]);
  const [detailPo, setDetailPo] = useState<any | null>(null);

  const { data: suppliers = [], isLoading: loadingSups } = useQuery<any[]>({ queryKey: ['suppliers'], queryFn: () => apiFetch('/suppliers') });
  const { data: pos = [], isLoading: loadingPos } = useQuery<any[]>({ queryKey: ['purchase-orders'], queryFn: () => apiFetch('/suppliers/pos') });
  const { data: medicines = [] } = useQuery<any[]>({ queryKey: ['pharmacy-medicines'], queryFn: () => apiFetch('/pharmacy/medicines') });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['suppliers'] });
    qc.invalidateQueries({ queryKey: ['purchase-orders'] });
    qc.invalidateQueries({ queryKey: ['pharmacy-medicines'] });
    qc.invalidateQueries({ queryKey: ['inventory-low-stock'] });
  };

  const saveSupMut = useMutation({
    mutationFn: () =>
      apiFetch(editSup ? `/suppliers/${editSup.id}` : '/suppliers', {
        method: editSup ? 'PATCH' : 'POST',
        body: JSON.stringify({ ...supForm, rating: Number(supForm.rating || 4.5) }),
      }),
    onSuccess: () => { invalidate(); toast.success(editSup ? 'Supplier updated' : 'Supplier added'); setSupModal(false); setEditSup(null); },
    onError: (e: Error) => toast.error(e.message),
  });

  const delSupMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/suppliers/${id}`, { method: 'DELETE' }),
    onSuccess: () => { invalidate(); toast.success('Supplier deleted'); setDelSup(null); },
    onError: (e: Error) => toast.error(e.message),
  });

  const savePoMut = useMutation({
    mutationFn: () =>
      apiFetch(editPo ? `/suppliers/pos/${editPo.id}` : '/suppliers/pos', {
        method: editPo ? 'PATCH' : 'POST',
        body: JSON.stringify({
          supplierId: poSupplierId,
          expectedDate: poExpectedDate || undefined,
          notes: poNotes || undefined,
          items: poLines.filter((l) => l.medicineId),
        }),
      }),
    onSuccess: () => { invalidate(); toast.success(editPo ? 'Purchase order updated' : 'Draft purchase order created'); setPoModal(false); setEditPo(null); },
    onError: (e: Error) => toast.error(e.message),
  });

  const poActionMut = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'approve' | 'receive' | 'cancel' }) =>
      apiFetch(`/suppliers/pos/${id}/${action}`, { method: 'PATCH' }),
    onSuccess: (_d, vars) => {
      invalidate();
      toast.success(vars.action === 'approve' ? 'PO approved' : vars.action === 'receive' ? 'PO marked received & stock updated' : 'PO cancelled');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const openCreatePo = () => {
    setEditPo(null);
    setPoSupplierId(suppliers[0]?.id ?? '');
    setPoExpectedDate(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
    setPoNotes('');
    setPoLines([{ medicineId: medicines[0]?.id ?? '', quantity: 50, unitCost: Number((Number(medicines[0]?.unitPrice ?? 4) * 0.6).toFixed(2)) }]);
    setPoModal(true);
  };

  const openEditPo = (po: any) => {
    setEditPo(po);
    setPoSupplierId(po.supplierId);
    setPoExpectedDate(po.expectedDate ? String(po.expectedDate).slice(0, 10) : '');
    setPoNotes(po.notes ?? '');
    setPoLines(
      (po.items ?? []).length > 0
        ? po.items.map((it: any) => ({ medicineId: it.medicineId, quantity: it.quantity, unitCost: it.unitCost }))
        : [{ medicineId: medicines[0]?.id ?? '', quantity: 50, unitCost: 2.5 }],
    );
    setPoModal(true);
  };

  const kpis = useMemo(() => {
    const draft = pos.filter((p) => p.status === 'DRAFT').length;
    const approved = pos.filter((p) => p.status === 'APPROVED').length;
    const received = pos.filter((p) => p.status === 'RECEIVED');
    const receivedSpend = received.reduce((s, p) => s + Number(p.totalCost ?? 0), 0);
    return { suppliers: suppliers.length, draft, approved, received: received.length, receivedSpend };
  }, [suppliers, pos]);

  const filteredPos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pos.filter((p) => {
      if (statusFilter && p.status !== statusFilter) return false;
      if (!q) return true;
      return `${p.poNumber} ${p.supplier?.name ?? ''} ${p.notes ?? ''}`.toLowerCase().includes(q);
    });
  }, [pos, search, statusFilter]);

  const filteredSups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter((s) => `${s.name} ${s.contact ?? s.contactName ?? ''} ${s.email ?? ''} ${s.phone ?? ''} ${s.address ?? ''}`.toLowerCase().includes(q));
  }, [suppliers, search]);

  const poTotal = poLines.reduce((s, l) => s + Number(l.quantity || 0) * Number(l.unitCost || 0), 0);
  const poTone = (s: string) => (s === 'RECEIVED' ? 'emerald' : s === 'APPROVED' ? 'blue' : s === 'CANCELLED' ? 'rose' : 'amber');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Suppliers &amp; POs</h1>
          <p className="text-sm text-slate-500">Vendor directory and strict Draft → Approved → Received purchase order workflow.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => { setEditSup(null); setSupForm(EMPTY_SUP); setSupModal(true); }}>
            <Plus className="h-4 w-4" /> Add Supplier
          </Button>
          <Button onClick={openCreatePo}>
            <Plus className="h-4 w-4" /> Create PO
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="p-4 flex items-center gap-3"><Building2 className="h-5 w-5 text-emerald-600 shrink-0" /><div><p className="text-xs text-slate-500">Suppliers</p>{loadingSups ? <Skeleton className="h-6 w-12 mt-1" /> : <p className="text-xl font-bold">{kpis.suppliers}</p>}</div></Card>
        <Card className="p-4 flex items-center gap-3"><FileText className="h-5 w-5 text-amber-600 shrink-0" /><div><p className="text-xs text-slate-500">Draft POs</p>{loadingPos ? <Skeleton className="h-6 w-12 mt-1" /> : <p className="text-xl font-bold text-amber-600">{kpis.draft}</p>}</div></Card>
        <Card className="p-4 flex items-center gap-3"><Clock className="h-5 w-5 text-blue-600 shrink-0" /><div><p className="text-xs text-slate-500">Approved (Pending Delivery)</p>{loadingPos ? <Skeleton className="h-6 w-12 mt-1" /> : <p className="text-xl font-bold text-blue-600">{kpis.approved}</p>}</div></Card>
        <Card className="p-4 flex items-center gap-3"><CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" /><div>{loadingPos ? <Skeleton className="h-3 w-20" /> : <p className="text-xs text-slate-500">Received ({kpis.received})</p>}{loadingPos ? <Skeleton className="h-6 w-20 mt-1" /> : <p className="text-xl font-bold">{fmtCurrency(kpis.receivedSpend)}</p>}</div></Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1">
          <button type="button" onClick={() => setTab('pos')} className={`px-3 py-1.5 text-xs font-medium rounded-md ${tab === 'pos' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}>Purchase Orders ({pos.length})</button>
          <button type="button" onClick={() => setTab('suppliers')} className={`px-3 py-1.5 text-xs font-medium rounded-md ${tab === 'suppliers' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}>Suppliers ({suppliers.length})</button>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search PO, supplier, contact..." className="pl-8 w-64 sm:w-72" />
          </div>
          {tab === 'pos' && (
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-40">
              <option value="">All Statuses</option>
              <option value="APPROVED">Approved</option>
              <option value="CANCELLED">Cancelled</option>
              <option value="DRAFT">Draft</option>
              <option value="RECEIVED">Received</option>
            </Select>
          )}
        </div>
      </div>

      {tab === 'pos' ? (
        <Card className="p-4 overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900">
                <th className="px-3 py-2.5 whitespace-nowrap">PO #</th>
                <th className="px-3 py-2.5">Supplier</th>
                <th className="px-3 py-2.5">Ordered / Expected</th>
                <th className="px-3 py-2.5 text-right">Items</th>
                <th className="px-3 py-2.5 text-right">Total Cost</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loadingPos ? (
                Array.from({ length: 3 }).map((_, idx) => (
                  <tr key={idx} className="border-b border-slate-100 dark:border-slate-800/70">
                    <td colSpan={7} className="px-3 py-3"><Skeleton className="h-5 w-full" /></td>
                  </tr>
                ))
              ) : (
                <>
                  {filteredPos.map((po) => (
                    <tr key={po.id} className="border-b border-slate-100 dark:border-slate-800/70">
                      <td className="px-3 py-2.5 font-mono text-xs font-semibold whitespace-nowrap">{po.poNumber}</td>
                      <td className="px-3 py-2.5 font-medium">{po.supplier?.name ?? '—'}</td>
                      <td className="px-3 py-2.5 text-xs whitespace-nowrap">
                        <div>Ordered: {fmtDateOnly(po.orderedAt)}</div>
                        <div className="text-slate-500">ETA: {fmtDateOnly(po.expectedDate)}</div>
                      </td>
                      <td className="px-3 py-2.5 text-right">{(po.items ?? []).length}</td>
                      <td className="px-3 py-2.5 text-right font-semibold">{fmtCurrency(Number(po.totalCost ?? 0))}</td>
                      <td className="px-3 py-2.5"><Badge tone={poTone(po.status)}>{fmtEnum(po.status)}</Badge></td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button variant="secondary" className="py-1 px-2 text-xs" onClick={() => setDetailPo(po)}><Eye className="h-3.5 w-3.5" /> View</Button>
                          <Button variant="secondary" className="py-1 px-2 text-xs" onClick={() => downloadAuthFile(`/api/suppliers/pos/${po.id}/pdf`, `po-${po.poNumber}.pdf`)}><FileDown className="h-3.5 w-3.5" /> PDF</Button>
                          {po.status === 'DRAFT' && (
                            <>
                              <Button className="py-1 px-2.5 text-xs" onClick={() => poActionMut.mutate({ id: po.id, action: 'approve' })}>Approve</Button>
                              <Button variant="ghost" className="py-1 px-1.5" onClick={() => openEditPo(po)} title="Edit PO"><Pencil className="h-3.5 w-3.5" /></Button>
                              <Button variant="ghost" className="py-1 px-1.5 text-rose-600" onClick={() => poActionMut.mutate({ id: po.id, action: 'cancel' })} title="Cancel PO"><XCircle className="h-3.5 w-3.5" /></Button>
                            </>
                          )}
                          {po.status === 'APPROVED' && (
                            <>
                              <Button className="py-1 px-2.5 text-xs" onClick={() => poActionMut.mutate({ id: po.id, action: 'receive' })}>Mark Received</Button>
                              <Button variant="ghost" className="py-1 px-1.5" onClick={() => openEditPo(po)} title="Edit PO"><Pencil className="h-3.5 w-3.5" /></Button>
                              <Button variant="ghost" className="py-1 px-1.5 text-rose-600" onClick={() => poActionMut.mutate({ id: po.id, action: 'cancel' })} title="Cancel PO"><XCircle className="h-3.5 w-3.5" /></Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredPos.length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center text-sm text-slate-400">No purchase orders found.</td></tr>}
                </>
              )}
            </tbody>
          </table>
        </Card>
      ) : (
        <Card className="p-4 overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900">
                <th className="px-3 py-2.5">Supplier Name</th>
                <th className="px-3 py-2.5">Contact Person</th>
                <th className="px-3 py-2.5">Email / Phone</th>
                <th className="px-3 py-2.5">Address</th>
                <th className="px-3 py-2.5 text-right">Rating</th>
                <th className="px-3 py-2.5 text-right">POs</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loadingSups ? (
                Array.from({ length: 3 }).map((_, idx) => (
                  <tr key={idx} className="border-b border-slate-100 dark:border-slate-800/70">
                    <td colSpan={7} className="px-3 py-3"><Skeleton className="h-5 w-full" /></td>
                  </tr>
                ))
              ) : (
                <>
                  {filteredSups.map((s) => (
                    <tr key={s.id} className="border-b border-slate-100 dark:border-slate-800/70">
                      <td className="px-3 py-2.5 font-medium">{s.name}</td>
                      <td className="px-3 py-2.5 text-xs">{s.contact ?? s.contactName ?? '—'}</td>
                      <td className="px-3 py-2.5 text-xs">
                        <div>{s.email ?? '—'}</div>
                        <div className="text-slate-500">{s.phone ?? '—'}</div>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-600 dark:text-slate-400 max-w-xs">{s.address ?? '—'}</td>
                      <td className="px-3 py-2.5 text-right font-semibold">{Number(s.rating ?? 0).toFixed(1)}</td>
                      <td className="px-3 py-2.5 text-right">{s._count?.purchaseOrders ?? 0}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-right space-x-1">
                        <Button variant="ghost" className="py-1 px-1.5" onClick={() => { setEditSup(s); setSupForm({ name: s.name, contact: s.contact ?? s.contactName ?? '', email: s.email ?? '', phone: s.phone ?? '', address: s.address ?? '', rating: String(s.rating ?? 4.5) }); setSupModal(true); }}><Pencil className="h-3.5 w-3.5" /></Button>
                        <Button variant="ghost" className="py-1 px-1.5 text-rose-600" onClick={() => setDelSup(s)}><Trash2 className="h-3.5 w-3.5" /></Button>
                      </td>
                    </tr>
                  ))}
                  {filteredSups.length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center text-sm text-slate-400">No suppliers found.</td></tr>}
                </>
              )}
            </tbody>
          </table>
        </Card>
      )}

      {supModal && (
        <QuickModal title={editSup ? 'Edit Supplier' : 'Add Supplier'} onClose={() => setSupModal(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveSupMut.mutate(); }}>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Supplier Name *</label><Input required value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Contact Person</label><Input value={supForm.contact} onChange={(e) => setSupForm({ ...supForm, contact: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Rating (1–5)</label><Input type="number" step="0.1" min={1} max={5} value={supForm.rating} onChange={(e) => setSupForm({ ...supForm, rating: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Email</label><Input type="email" value={supForm.email} onChange={(e) => setSupForm({ ...supForm, email: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Phone</label><Input value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} /></div>
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Address</label><Input value={supForm.address} onChange={(e) => setSupForm({ ...supForm, address: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setSupModal(false)}>Cancel</Button>
              <Button type="submit" disabled={saveSupMut.isPending}>Save Supplier</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {delSup && (
        <QuickModal title="Delete Supplier" onClose={() => setDelSup(null)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">Delete <strong>{delSup.name}</strong>? Suppliers with linked purchase orders cannot be deleted.</p>
          <div className="flex justify-end gap-2 pt-4">
            <Button variant="secondary" onClick={() => setDelSup(null)}>Cancel</Button>
            <Button variant="danger" onClick={() => delSupMut.mutate(delSup.id)}>Delete</Button>
          </div>
        </QuickModal>
      )}

      {poModal && (
        <QuickModal title={editPo ? `Edit PO — ${editPo.poNumber}` : 'Create Purchase Order'} size="lg" onClose={() => setPoModal(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); savePoMut.mutate(); }}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Supplier *</label>
                <SearchableSelect
                  required
                  value={poSupplierId}
                  onChange={setPoSupplierId}
                  options={suppliers.map((s) => ({ value: s.id, label: s.name, sublabel: s.phone ?? s.contact ?? undefined }))}
                  placeholder="Select supplier..."
                  searchPlaceholder="Search supplier..."
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Expected Delivery Date</label>
                <Input type="date" value={poExpectedDate} onChange={(e) => setPoExpectedDate(e.target.value)} />
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-slate-600">Line Items</label>
                <Button type="button" variant="secondary" className="py-1 px-2 text-xs" onClick={() => setPoLines([...poLines, { medicineId: medicines[0]?.id ?? '', quantity: 50, unitCost: 2.5 }])}>+ Add Line</Button>
              </div>
              <div className="grid grid-cols-12 gap-2 text-[11px] font-medium text-slate-500 px-1">
                <span className="col-span-6">Medicine</span>
                <span className="col-span-2">Qty</span>
                <span className="col-span-3">Unit Cost (৳)</span>
                <span className="col-span-1"></span>
              </div>
              {poLines.map((line, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <div className="col-span-6">
                    <SearchableSelect
                      required
                      value={line.medicineId}
                      onChange={(val) => {
                        const med = medicines.find((m) => m.id === val);
                        const next = [...poLines];
                        next[idx] = { ...line, medicineId: val, unitCost: med ? Number((Number(med.unitPrice) * 0.6).toFixed(2)) : line.unitCost };
                        setPoLines(next);
                      }}
                      options={medicines.map((m) => ({ value: m.id, label: m.name, sublabel: [m.strength, m.genericName].filter(Boolean).join(' · ') || undefined }))}
                      placeholder="Select medicine..."
                      searchPlaceholder="Search medicine..."
                    />
                  </div>
                  <Input required type="number" min={1} value={line.quantity} onChange={(e) => { const next = [...poLines]; next[idx] = { ...line, quantity: Number(e.target.value) }; setPoLines(next); }} className="col-span-2 py-1.5 text-xs" />
                  <Input required type="number" step="0.01" min={0} value={line.unitCost} onChange={(e) => { const next = [...poLines]; next[idx] = { ...line, unitCost: Number(e.target.value) }; setPoLines(next); }} className="col-span-3 py-1.5 text-xs" />
                  <button type="button" onClick={() => setPoLines(poLines.filter((_, i) => i !== idx))} disabled={poLines.length === 1} className="col-span-1 text-rose-500 disabled:opacity-30"><Trash2 className="h-4 w-4 mx-auto" /></button>
                </div>
              ))}
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Notes</label><Input value={poNotes} onChange={(e) => setPoNotes(e.target.value)} placeholder="Delivery terms, special storage..." /></div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-900 p-3 flex justify-between text-sm font-bold">
              <span>Total PO Amount</span>
              <span>{fmtCurrency(poTotal)}</span>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setPoModal(false)}>Cancel</Button>
              <Button type="submit" disabled={savePoMut.isPending}>{editPo ? 'Save Changes' : 'Create Draft PO'}</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {detailPo && (
        <QuickModal title={`Purchase Order — ${detailPo.poNumber}`} size="lg" onClose={() => setDetailPo(null)}>
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="bg-slate-50 dark:bg-slate-900 rounded-lg p-2.5"><p className="text-slate-500">Supplier</p><p className="font-semibold">{detailPo.supplier?.name}</p></div>
              <div className="bg-slate-50 dark:bg-slate-900 rounded-lg p-2.5"><p className="text-slate-500">Status</p><Badge tone={poTone(detailPo.status)}>{fmtEnum(detailPo.status)}</Badge></div>
              <div className="bg-slate-50 dark:bg-slate-900 rounded-lg p-2.5"><p className="text-slate-500">Ordered</p><p className="font-semibold">{fmtDateOnly(detailPo.orderedAt)}</p></div>
              <div className="bg-slate-50 dark:bg-slate-900 rounded-lg p-2.5"><p className="text-slate-500">Expected Delivery</p><p className="font-semibold">{fmtDateOnly(detailPo.expectedDate)}</p></div>
            </div>
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500">
                  <th className="py-2 text-left">Medicine</th>
                  <th className="py-2 text-right">Qty</th>
                  <th className="py-2 text-right">Unit Cost</th>
                  <th className="py-2 text-right">Line Total</th>
                </tr>
              </thead>
              <tbody>
                {(detailPo.items ?? []).map((it: any) => (
                  <tr key={it.id} className="border-b border-slate-100 dark:border-slate-800">
                    <td className="py-2 font-medium">{it.medicine?.name}</td>
                    <td className="py-2 text-right">{it.quantity}</td>
                    <td className="py-2 text-right">{fmtCurrency(Number(it.unitCost))}</td>
                    <td className="py-2 text-right font-semibold">{fmtCurrency(Number(it.quantity) * Number(it.unitCost))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {detailPo.notes && <p className="text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-900 p-2.5 rounded-lg"><strong>Notes:</strong> {detailPo.notes}</p>}
            <div className="flex justify-between items-center pt-2 border-t border-slate-200 dark:border-slate-800">
              <Button variant="secondary" onClick={() => downloadAuthFile(`/api/suppliers/pos/${detailPo.id}/pdf`, `po-${detailPo.poNumber}.pdf`)}><FileDown className="h-4 w-4" /> Export PDF</Button>
              <div className="text-base font-bold">Total: {fmtCurrency(Number(detailPo.totalCost))}</div>
            </div>
          </div>
        </QuickModal>
      )}
    </div>
  );
}
