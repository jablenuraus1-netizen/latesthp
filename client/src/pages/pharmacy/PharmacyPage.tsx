import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Boxes, ChevronDown, ChevronRight, PackagePlus, Pencil, Pill, Plus, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { fmtCurrency, fmtDateOnly, fmtDateTime, fmtEnum, sortByNameAsc } from '../../lib/utils';
import { MEDICATION_CATEGORIES } from '../../lib/options';

const DOSAGE_FORMS = ['Capsule', 'Drops', 'Inhaler', 'Injection', 'Ointment', 'Powder', 'Solution', 'Syrup', 'Tablet'];

const EMPTY_MED = {
  code: '',
  name: '',
  genericName: '',
  category: 'Antibiotics',
  dosageForm: 'Tablet',
  strength: '500mg',
  manufacturer: '',
  unitPrice: '5',
  reorderLevel: '50',
  interactions: '',
};

export function PharmacyPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'medicines' | 'movements'>('medicines');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [stockFilter, setStockFilter] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [medModalOpen, setMedModalOpen] = useState(false);
  const [editingMed, setEditingMed] = useState<any | null>(null);
  const [medForm, setMedForm] = useState(EMPTY_MED);
  const [batchMed, setBatchMed] = useState<any | null>(null);
  const [batchForm, setBatchForm] = useState({ batchNumber: '', quantity: '100', costPrice: '2.50', expiryDate: '' });
  const [dispenseMed, setDispenseMed] = useState<any | null>(null);
  const [dispenseForm, setDispenseForm] = useState({ quantity: '1', reference: '', notes: '' });
  const [adjustMed, setAdjustMed] = useState<any | null>(null);
  const [adjustForm, setAdjustForm] = useState({ quantity: '0', notes: '' });
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);

  const { data: medicines = [], isLoading } = useQuery<any[]>({ queryKey: ['pharmacy-medicines'], queryFn: () => apiFetch('/pharmacy/medicines') });
  const { data: movements = [] } = useQuery<any[]>({ queryKey: ['pharmacy-movements'], queryFn: () => apiFetch('/pharmacy/movements') });
  const { data: expiringBatches = [] } = useQuery<any[]>({ queryKey: ['inventory-expiring'], queryFn: () => apiFetch('/inventory/expiring?days=120') });

  const categories = useMemo(() => sortByNameAsc(Array.from(new Set(medicines.map((m) => m.category).filter(Boolean)))), [medicines]);

  const enriched = useMemo(() => {
    const now = Date.now();
    return medicines.map((m) => {
      const batches = [...(m.batches ?? [])].sort((a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime());
      const totalQty = batches.reduce((s, b) => s + Number(b.quantity), 0);
      const earliest = batches.find((b) => b.quantity > 0) ?? null;
      const daysToExpiry = earliest ? Math.ceil((new Date(earliest.expiryDate).getTime() - now) / 86400000) : null;
      return { ...m, batches, totalQty, earliest, daysToExpiry };
    });
  }, [medicines]);

  const kpis = useMemo(() => {
    const totalUnits = enriched.reduce((s, m) => s + m.totalQty, 0);
    const lowStock = enriched.filter((m) => m.totalQty <= m.reorderLevel).length;
    const exp90Batches = expiringBatches.filter((b: any) => b.daysLeft <= 90);
    const expiringSoon = exp90Batches.length;
    const expiringMeds = new Set(exp90Batches.map((b: any) => b.medicineId)).size;
    return { count: enriched.length, totalUnits, lowStock, expiringSoon, expiringMeds };
  }, [enriched, expiringBatches]);

  const filteredMeds = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter((m) => {
      if (categoryFilter && m.category !== categoryFilter) return false;
      if (stockFilter === 'LOW' && !(m.totalQty > 0 && m.totalQty <= m.reorderLevel)) return false;
      if (stockFilter === 'OUT' && m.totalQty !== 0) return false;
      if (stockFilter === 'EXPIRING' && !(m.daysToExpiry !== null && m.daysToExpiry <= 90 && m.totalQty > 0)) return false;
      if (!q) return true;
      return `${m.code} ${m.name} ${m.genericName} ${m.category} ${m.manufacturer ?? ''}`.toLowerCase().includes(q);
    });
  }, [enriched, search, categoryFilter, stockFilter]);

  const filteredMovements = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return movements;
    return movements.filter((mv) => `${mv.medicine?.name ?? ''} ${mv.medicine?.code ?? ''} ${mv.type} ${mv.reference ?? ''} ${mv.notes ?? ''}`.toLowerCase().includes(q));
  }, [movements, search]);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['pharmacy-medicines'] });
    qc.invalidateQueries({ queryKey: ['pharmacy-movements'] });
    qc.invalidateQueries({ queryKey: ['inventory-low-stock'] });
    qc.invalidateQueries({ queryKey: ['inventory-expiring'] });
  };

  const saveMedMut = useMutation({
    mutationFn: () =>
      apiFetch(editingMed ? `/pharmacy/medicines/${editingMed.id}` : '/pharmacy/medicines', {
        method: editingMed ? 'PATCH' : 'POST',
        body: JSON.stringify({ ...medForm, unitPrice: Number(medForm.unitPrice), reorderLevel: Number(medForm.reorderLevel) }),
      }),
    onSuccess: () => {
      invalidate();
      toast.success(editingMed ? 'Medicine updated' : 'Medicine added to catalog');
      setMedModalOpen(false);
      setEditingMed(null);
      setMedForm(EMPTY_MED);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMedMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/pharmacy/medicines/${id}`, { method: 'DELETE' }),
    onSuccess: () => { invalidate(); toast.success('Medicine removed'); setDeleteTarget(null); },
    onError: (e: Error) => toast.error(e.message),
  });

  const batchMut = useMutation({
    mutationFn: () =>
      apiFetch('/pharmacy/batches', {
        method: 'POST',
        body: JSON.stringify({ ...batchForm, medicineId: batchMed.id, quantity: Number(batchForm.quantity), costPrice: Number(batchForm.costPrice) }),
      }),
    onSuccess: () => { invalidate(); toast.success('Batch received'); setBatchMed(null); },
    onError: (e: Error) => toast.error(e.message),
  });

  const dispenseMut = useMutation({
    mutationFn: () =>
      apiFetch('/pharmacy/dispense', {
        method: 'POST',
        body: JSON.stringify({ medicineId: dispenseMed.id, quantity: Number(dispenseForm.quantity), reference: dispenseForm.reference || undefined, notes: dispenseForm.notes || undefined }),
      }),
    onSuccess: () => { invalidate(); toast.success('Dispensed via FEFO'); setDispenseMed(null); },
    onError: (e: Error) => toast.error(e.message),
  });

  const adjustMut = useMutation({
    mutationFn: () =>
      apiFetch('/inventory/adjust', {
        method: 'POST',
        body: JSON.stringify({ medicineId: adjustMed.id, quantity: Number(adjustForm.quantity), notes: adjustForm.notes || 'Manual stock adjustment' }),
      }),
    onSuccess: () => { invalidate(); toast.success('Stock adjusted'); setAdjustMed(null); },
    onError: (e: Error) => toast.error(e.message),
  });

  const batchBadge = (expiryDate: string) => {
    const days = Math.ceil((new Date(expiryDate).getTime() - Date.now()) / 86400000);
    if (days < 0) return <Badge tone="rose">Expired</Badge>;
    if (days <= 30) return <Badge tone="rose">Critical ({days}d)</Badge>;
    if (days <= 90) return <Badge tone="amber">Expiring ({days}d)</Badge>;
    return <Badge tone="emerald">OK ({days}d)</Badge>;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Pharmacy (FEFO)</h1>
          <p className="text-sm text-slate-500">First-Expired, First-Out batch inventory, dispensing, and stock movement ledger.</p>
        </div>
        <Button onClick={() => { setEditingMed(null); setMedForm(EMPTY_MED); setMedModalOpen(true); }}>
          <Plus className="h-4 w-4" /> Add Medicine
        </Button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="p-4 flex items-center gap-3"><Pill className="h-5 w-5 text-emerald-600" /><div><p className="text-xs text-slate-500">Catalog Items</p><p className="text-xl font-bold">{kpis.count}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><Boxes className="h-5 w-5 text-blue-600" /><div><p className="text-xs text-slate-500">Total Units</p><p className="text-xl font-bold">{kpis.totalUnits.toLocaleString()}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><AlertTriangle className="h-5 w-5 text-amber-600" /><div><p className="text-xs text-slate-500">Low / Out of Stock</p><p className="text-xl font-bold text-amber-600">{kpis.lowStock}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><AlertTriangle className="h-5 w-5 text-rose-600 shrink-0" /><div><p className="text-xs text-slate-500">Expiring ≤ 90d</p><p className="text-xl font-bold text-rose-600">{kpis.expiringSoon}</p><p className="text-[11px] text-slate-400">batches ({kpis.expiringMeds} meds)</p></div></Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1">
          <button type="button" onClick={() => setTab('medicines')} className={`px-3 py-1.5 text-xs font-medium rounded-md ${tab === 'medicines' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}>Medicines &amp; FEFO Batches</button>
          <button type="button" onClick={() => setTab('movements')} className={`px-3 py-1.5 text-xs font-medium rounded-md ${tab === 'movements' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}>Stock Movements ({movements.length})</button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search medicine, code, ref..." className="pl-8 w-64 sm:w-72" />
          </div>
          {tab === 'medicines' && (
            <>
              <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="w-40">
                <option value="">All Categories</option>
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
              <Select value={stockFilter} onChange={(e) => setStockFilter(e.target.value)} className="w-40">
                <option value="">All Stock States</option>
                <option value="EXPIRING">Expiring ≤ 90d</option>
                <option value="LOW">Low Stock</option>
                <option value="OUT">Out of Stock</option>
              </Select>
            </>
          )}
        </div>
      </div>

      {tab === 'medicines' ? (
        <Card className="p-4 overflow-x-auto">
          {isLoading ? (
            <p className="text-sm text-slate-500 py-6 text-center">Loading pharmacy catalog...</p>
          ) : (
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900">
                  <th className="px-2 py-2.5 w-8"></th>
                  <th className="px-3 py-2.5">Medicine</th>
                  <th className="px-3 py-2.5">Category</th>
                  <th className="px-3 py-2.5">Unit Price</th>
                  <th className="px-3 py-2.5">Stock / Reorder</th>
                  <th className="px-3 py-2.5">Next Expiry (FEFO)</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredMeds.map((m) => {
                  const isOpen = Boolean(expanded[m.id]);
                  return (
                    <React.Fragment key={m.id}>
                      <tr className="border-b border-slate-100 dark:border-slate-800/70 hover:bg-slate-50/70 dark:hover:bg-slate-900/50">
                        <td className="px-2 py-2.5">
                          <button type="button" onClick={() => setExpanded((p) => ({ ...p, [m.id]: !p[m.id] }))} className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800" title="Toggle FEFO batches">
                            {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                          </button>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium">{m.name} <span className="text-xs text-slate-400">({m.strength})</span></div>
                          <div className="text-xs text-slate-500">{m.genericName} • {m.dosageForm}</div>
                        </td>
                        <td className="px-3 py-2.5 text-xs">{m.category}</td>
                        <td className="px-3 py-2.5">{fmtCurrency(Number(m.unitPrice))}</td>
                        <td className="px-3 py-2.5">
                          <Badge tone={m.totalQty === 0 ? 'rose' : m.totalQty <= m.reorderLevel ? 'amber' : 'emerald'}>
                            {m.totalQty} / {m.reorderLevel}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-xs">
                          {m.totalQty === 0 ? (
                            <span className="text-slate-400">Out of stock</span>
                          ) : m.earliest ? (
                            <div className="flex items-center gap-1.5">
                              <span>{fmtDateOnly(m.earliest.expiryDate)}</span>
                              {batchBadge(m.earliest.expiryDate)}
                            </div>
                          ) : <span className="text-slate-400">No batches</span>}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button variant="primary" className="py-1 px-2 text-xs" disabled={m.totalQty <= 0} onClick={() => { setDispenseMed(m); setDispenseForm({ quantity: '1', reference: '', notes: '' }); }}>Dispense</Button>
                            <Button variant="secondary" className="py-1 px-2 text-xs" onClick={() => { setAdjustMed(m); setAdjustForm({ quantity: '10', notes: '' }); }}>Adjust</Button>
                            <Button variant="secondary" className="py-1 px-2 text-xs" onClick={() => { setBatchMed(m); setBatchForm({ batchNumber: `B-${Date.now().toString().slice(-5)}`, quantity: '100', costPrice: String((Number(m.unitPrice) * 0.6).toFixed(2)), expiryDate: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10) }); }} title="Receive batch"><PackagePlus className="h-3.5 w-3.5" /></Button>
                            <Button variant="ghost" className="py-1 px-1.5" onClick={() => { setEditingMed(m); setMedForm({ code: m.code, name: m.name, genericName: m.genericName, category: m.category, dosageForm: m.dosageForm, strength: m.strength, manufacturer: m.manufacturer ?? '', unitPrice: String(m.unitPrice), reorderLevel: String(m.reorderLevel), interactions: m.interactions ?? '' }); setMedModalOpen(true); }} title="Edit"><Pencil className="h-3.5 w-3.5" /></Button>
                            <Button variant="ghost" className="py-1 px-1.5 text-rose-600" onClick={() => setDeleteTarget(m)} title="Delete"><Trash2 className="h-3.5 w-3.5" /></Button>
                          </div>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-slate-50/90 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800">
                          <td colSpan={7} className="px-8 py-3">
                            <p className="text-xs font-semibold uppercase text-slate-500 mb-2">FEFO Batch Queue (Earliest Expiry First)</p>
                            {m.batches.length === 0 ? (
                              <p className="text-xs text-slate-400">No batches received yet.</p>
                            ) : (
                              <table className="w-full text-xs">
                                <thead>
                                  <tr className="text-slate-500 border-b border-slate-200 dark:border-slate-700">
                                    <th className="py-1.5 text-left">FEFO #</th>
                                    <th className="py-1.5 text-left">Batch Number</th>
                                    <th className="py-1.5 text-left">Expiry Date</th>
                                    <th className="py-1.5 text-left">Status</th>
                                    <th className="py-1.5 text-right">Unit Cost</th>
                                    <th className="py-1.5 text-right">Quantity</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {m.batches.map((b: any, idx: number) => (
                                    <tr key={b.id} className="border-b border-slate-100 dark:border-slate-800 last:border-0">
                                      <td className="py-1.5 font-mono">{idx + 1}</td>
                                      <td className="py-1.5 font-mono font-medium">{b.batchNumber}</td>
                                      <td className="py-1.5">{fmtDateOnly(b.expiryDate)}</td>
                                      <td className="py-1.5">{batchBadge(b.expiryDate)}</td>
                                      <td className="py-1.5 text-right">{fmtCurrency(Number(b.costPrice))}</td>
                                      <td className="py-1.5 text-right font-semibold">{b.quantity}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
                {filteredMeds.length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center text-sm text-slate-400">No medicines match your filters.</td></tr>}
              </tbody>
            </table>
          )}
        </Card>
      ) : (
        <Card className="p-4 overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900">
                <th className="px-3 py-2.5">Timestamp</th>
                <th className="px-3 py-2.5">Medicine</th>
                <th className="px-3 py-2.5">Type</th>
                <th className="px-3 py-2.5 text-right">Qty</th>
                <th className="px-3 py-2.5">Reference</th>
                <th className="px-3 py-2.5">Notes</th>
              </tr>
            </thead>
            <tbody>
              {filteredMovements.map((mv: any) => (
                <tr key={mv.id} className="border-b border-slate-100 dark:border-slate-800/70">
                  <td className="px-3 py-2 whitespace-nowrap text-xs text-slate-600 dark:text-slate-400">{fmtDateTime(mv.createdAt)}</td>
                  <td className="px-3 py-2 font-medium">{mv.medicine?.name ?? '—'}</td>
                  <td className="px-3 py-2"><Badge tone={mv.type === 'IN' ? 'emerald' : mv.type === 'DISPENSE' || mv.type === 'OUT' ? 'blue' : mv.type === 'EXPIRED' ? 'rose' : 'amber'}>{fmtEnum(mv.type)}</Badge></td>
                  <td className="px-3 py-2 text-right font-mono font-semibold">{mv.quantity > 0 && mv.type === 'ADJUSTMENT' ? `+${mv.quantity}` : mv.quantity}</td>
                  <td className="px-3 py-2 font-mono text-xs">{mv.reference ?? '—'}</td>
                  <td className="px-3 py-2 text-xs text-slate-600 dark:text-slate-400">{mv.notes ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {medModalOpen && (
        <QuickModal title={editingMed ? `Edit Medicine — ${editingMed.code}` : 'Add Medicine'} size="lg" onClose={() => setMedModalOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveMedMut.mutate(); }}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Brand / Name *</label><Input required value={medForm.name} onChange={(e) => setMedForm({ ...medForm, name: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Generic Name *</label><Input required value={medForm.genericName} onChange={(e) => setMedForm({ ...medForm, genericName: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Code (optional auto)</label><Input value={medForm.code} disabled={Boolean(editingMed)} onChange={(e) => setMedForm({ ...medForm, code: e.target.value })} /></div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
                <Select value={medForm.category} onChange={(e) => setMedForm({ ...medForm, category: e.target.value })}>
                  {sortByNameAsc(
                    Array.from(new Set([...MEDICATION_CATEGORIES, ...(medForm.category ? [medForm.category] : [])])),
                  ).map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Dosage Form</label>
                <Select value={medForm.dosageForm} onChange={(e) => setMedForm({ ...medForm, dosageForm: e.target.value })}>
                  {sortByNameAsc(
                    Array.from(new Set([...DOSAGE_FORMS, ...(medForm.dosageForm ? [medForm.dosageForm] : [])])),
                  ).map((df) => (
                    <option key={df} value={df}>{df}</option>
                  ))}
                </Select>
              </div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Strength</label><Input value={medForm.strength} onChange={(e) => setMedForm({ ...medForm, strength: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Unit Price (৳)</label><Input type="number" step="0.01" min={0} value={medForm.unitPrice} onChange={(e) => setMedForm({ ...medForm, unitPrice: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Reorder Level</label><Input type="number" min={0} value={medForm.reorderLevel} onChange={(e) => setMedForm({ ...medForm, reorderLevel: e.target.value })} /></div>
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Manufacturer</label><Input value={medForm.manufacturer} onChange={(e) => setMedForm({ ...medForm, manufacturer: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setMedModalOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMedMut.isPending}>{saveMedMut.isPending ? 'Saving...' : editingMed ? 'Save Changes' : 'Add Medicine'}</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {batchMed && (
        <QuickModal title={`Receive Batch — ${batchMed.name}`} onClose={() => setBatchMed(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); batchMut.mutate(); }}>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Batch Number *</label><Input required value={batchForm.batchNumber} onChange={(e) => setBatchForm({ ...batchForm, batchNumber: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Quantity *</label><Input required type="number" min={1} value={batchForm.quantity} onChange={(e) => setBatchForm({ ...batchForm, quantity: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Unit Cost (৳)</label><Input required type="number" step="0.01" min={0} value={batchForm.costPrice} onChange={(e) => setBatchForm({ ...batchForm, costPrice: e.target.value })} /></div>
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Expiry Date *</label><Input required type="date" value={batchForm.expiryDate} onChange={(e) => setBatchForm({ ...batchForm, expiryDate: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setBatchMed(null)}>Cancel</Button>
              <Button type="submit" disabled={batchMut.isPending}>Receive Batch</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {dispenseMed && (
        <QuickModal title={`FEFO Dispense — ${dispenseMed.name}`} onClose={() => setDispenseMed(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); dispenseMut.mutate(); }}>
            <p className="text-xs text-slate-500">Available stock: <strong>{dispenseMed.totalQty}</strong> units. Earliest-expiring batches are deducted first.</p>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Quantity *</label><Input required type="number" min={1} max={dispenseMed.totalQty} value={dispenseForm.quantity} onChange={(e) => setDispenseForm({ ...dispenseForm, quantity: e.target.value })} /></div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Prescription / Ref</label><Input value={dispenseForm.reference} onChange={(e) => setDispenseForm({ ...dispenseForm, reference: e.target.value })} placeholder="RX-..." /></div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Notes</label><Input value={dispenseForm.notes} onChange={(e) => setDispenseForm({ ...dispenseForm, notes: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setDispenseMed(null)}>Cancel</Button>
              <Button type="submit" disabled={dispenseMut.isPending}>Dispense Stock</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {adjustMed && (
        <QuickModal title={`Adjust Stock — ${adjustMed.name}`} onClose={() => setAdjustMed(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); adjustMut.mutate(); }}>
            <p className="text-xs text-slate-500">Use positive numbers to add units or negative numbers to deduct. Current total: <strong>{adjustMed.totalQty}</strong></p>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Quantity Delta *</label><Input required type="number" value={adjustForm.quantity} onChange={(e) => setAdjustForm({ ...adjustForm, quantity: e.target.value })} /></div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Reason / Notes *</label><Input required value={adjustForm.notes} onChange={(e) => setAdjustForm({ ...adjustForm, notes: e.target.value })} placeholder="Cycle count correction, damaged stock..." /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setAdjustMed(null)}>Cancel</Button>
              <Button type="submit" disabled={adjustMut.isPending}>Apply Adjustment</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {deleteTarget && (
        <QuickModal title="Remove Medicine" onClose={() => setDeleteTarget(null)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">Remove <strong>{deleteTarget.name}</strong> ({deleteTarget.code}) from the active pharmacy catalog?</p>
          <div className="flex justify-end gap-2 pt-4">
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="danger" onClick={() => deleteMedMut.mutate(deleteTarget.id)}>Delete</Button>
          </div>
        </QuickModal>
      )}
    </div>
  );
}
