import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Banknote, CalendarClock, PackageX, Search, ShoppingCart } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtCurrency, fmtDateOnly, fmtEnum } from '../../lib/utils';

export function InventoryPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [tab, setTab] = useState<'low' | 'expiring'>('low');
  const [search, setSearch] = useState('');
  const [outOnly, setOutOnly] = useState(false);
  const [poItem, setPoItem] = useState<any | null>(null);
  const [poForm, setPoForm] = useState({ supplierId: '', quantity: '', unitCost: '', notes: '' });
  const [adjustItem, setAdjustItem] = useState<any | null>(null);
  const [adjustForm, setAdjustForm] = useState({ quantity: '20', notes: '' });

  const { data: lowStock = [], isLoading: loadingLow } = useQuery<any[]>({ queryKey: ['inventory-low-stock'], queryFn: () => apiFetch('/inventory/low-stock') });
  const { data: expiring = [], isLoading: loadingExp } = useQuery<any[]>({ queryKey: ['inventory-expiring'], queryFn: () => apiFetch('/inventory/expiring?days=120') });
  const { data: suppliers = [] } = useQuery<any[]>({ queryKey: ['suppliers'], queryFn: () => apiFetch('/suppliers') });

  const createPoMut = useMutation({
    mutationFn: () =>
      apiFetch('/suppliers/pos', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: poForm.supplierId,
          notes: poForm.notes || `Reorder from Inventory Alerts for ${poItem.name}`,
          items: [{ medicineId: poItem.id, quantity: Number(poForm.quantity), unitCost: Number(poForm.unitCost) }],
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['purchase-orders'] });
      toast.success('Draft PO created — redirecting to Suppliers & POs');
      setPoItem(null);
      navigate('/suppliers');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const adjustMut = useMutation({
    mutationFn: () =>
      apiFetch('/inventory/adjust', {
        method: 'POST',
        body: JSON.stringify({ medicineId: adjustItem.id, quantity: Number(adjustForm.quantity), notes: adjustForm.notes || 'Stock replenishment adjustment' }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['inventory-low-stock'] });
      qc.invalidateQueries({ queryKey: ['inventory-expiring'] });
      qc.invalidateQueries({ queryKey: ['pharmacy-medicines'] });
      toast.success('Inventory adjusted');
      setAdjustItem(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const kpis = useMemo(() => {
    const outCount = lowStock.filter((m) => m.totalQty === 0).length;
    const onlyLowCount = lowStock.filter((m) => m.totalQty > 0).length;
    const estReorder = lowStock.reduce((s, m) => s + Number(m.suggestedReorderQty ?? 0) * Number(m.unitCost ?? 0), 0);
    const exp90Batches = expiring.filter((b) => b.daysLeft <= 90);
    const exp90 = exp90Batches.length;
    const exp90Meds = new Set(exp90Batches.map((b) => b.medicineId)).size;
    return { lowCount: onlyLowCount, outCount, totalAlerts: lowStock.length, exp90, exp90Meds, estReorder };
  }, [lowStock, expiring]);

  const filteredLow = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lowStock.filter((m) => {
      if (outOnly && m.totalQty > 0) return false;
      if (!q) return true;
      return `${m.code} ${m.name} ${m.genericName ?? ''} ${m.category ?? ''}`.toLowerCase().includes(q);
    });
  }, [lowStock, search, outOnly]);

  const filteredExp = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return expiring;
    return expiring.filter((b) => `${b.batchNumber} ${b.medicine?.name ?? ''} ${b.medicine?.code ?? ''}`.toLowerCase().includes(q));
  }, [expiring, search]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Inventory Alerts</h1>
        <p className="text-sm text-slate-500">Monitor low/out-of-stock deficits, near-expiry FEFO batches, and create reorder POs in one click.</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="p-4 flex items-center gap-3"><AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" /><div><p className="text-xs text-slate-500">Low Stock Items</p><p className="text-xl font-bold">{kpis.lowCount}</p><p className="text-[11px] text-slate-400">Total alerts: {kpis.totalAlerts}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><PackageX className="h-5 w-5 text-rose-600 shrink-0" /><div><p className="text-xs text-slate-500">Out of Stock</p><p className="text-xl font-bold text-rose-600">{kpis.outCount}</p><p className="text-[11px] text-slate-400">Zero on hand</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><CalendarClock className="h-5 w-5 text-orange-600 shrink-0" /><div><p className="text-xs text-slate-500">Expiring ≤ 90d</p><p className="text-xl font-bold text-orange-600">{kpis.exp90}</p><p className="text-[11px] text-slate-400">{kpis.exp90 === 1 ? 'batch' : 'batches'} ({kpis.exp90Meds} {kpis.exp90Meds === 1 ? 'med' : 'meds'})</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><Banknote className="h-5 w-5 text-emerald-600 shrink-0" /><div><p className="text-xs text-slate-500">Est. Reorder Value</p><p className="text-xl font-bold">{fmtCurrency(kpis.estReorder)}</p></div></Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1">
          <button type="button" onClick={() => setTab('low')} className={`px-3 py-1.5 text-xs font-medium rounded-md ${tab === 'low' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}>Low &amp; Out-of-Stock ({lowStock.length})</button>
          <button type="button" onClick={() => setTab('expiring')} className={`px-3 py-1.5 text-xs font-medium rounded-md ${tab === 'expiring' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}>Expiring Batches ({expiring.length})</button>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search code, medicine, batch..." className="pl-8 w-64 sm:w-72" />
          </div>
          {tab === 'low' && (
            <label className="flex items-center gap-1.5 text-xs font-medium px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer">
              <input type="checkbox" checked={outOnly} onChange={(e) => setOutOnly(e.target.checked)} className="accent-rose-600" />
              Out of Stock Only
            </label>
          )}
        </div>
      </div>

      {tab === 'low' ? (
        <Card className="p-4 overflow-x-auto">
          {loadingLow ? <p className="text-sm text-slate-500 py-6 text-center">Loading stock alerts...</p> : (
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900">
                  <th className="px-3 py-2.5">Medicine</th>
                  <th className="px-3 py-2.5 text-right">On Hand</th>
                  <th className="px-3 py-2.5 text-right">Reorder Lvl</th>
                  <th className="px-3 py-2.5 text-right">Deficit</th>
                  <th className="px-3 py-2.5 text-right">Suggested Qty</th>
                  <th className="px-3 py-2.5 text-right">Unit Cost</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredLow.map((m) => (
                  <tr key={m.id} className="border-b border-slate-100 dark:border-slate-800/70">
                    <td className="px-3 py-2.5">
                      <div className="font-medium">{m.name}</div>
                      <div className="text-xs text-slate-500">{m.category}</div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold">{m.totalQty}</td>
                    <td className="px-3 py-2.5 text-right font-mono">{m.reorderLevel}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-rose-600">-{m.deficit}</td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-400">{m.suggestedReorderQty}</td>
                    <td className="px-3 py-2.5 text-right">{fmtCurrency(Number(m.unitCost))}</td>
                    <td className="px-3 py-2.5"><Badge tone={m.totalQty === 0 ? 'rose' : 'amber'}>{m.totalQty === 0 ? 'Out of Stock' : 'Low Stock'}</Badge></td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-right space-x-1.5">
                      <Button variant="secondary" className="py-1 px-2 text-xs" onClick={() => { setAdjustItem(m); setAdjustForm({ quantity: String(Math.max(10, m.deficit || 20)), notes: '' }); }}>Adjust</Button>
                      <Button className="py-1 px-2.5 text-xs" onClick={() => { setPoItem(m); setPoForm({ supplierId: suppliers[0]?.id ?? '', quantity: String(m.suggestedReorderQty || m.reorderLevel || 50), unitCost: String(m.unitCost), notes: '' }); }}>
                        <ShoppingCart className="h-3.5 w-3.5" /> Create PO
                      </Button>
                    </td>
                  </tr>
                ))}
                {filteredLow.length === 0 && <tr><td colSpan={8} className="px-3 py-8 text-center text-sm text-slate-400">No low-stock items match your filter.</td></tr>}
              </tbody>
            </table>
          )}
        </Card>
      ) : (
        <Card className="p-4 overflow-x-auto">
          {loadingExp ? <p className="text-sm text-slate-500 py-6 text-center">Loading expiring batches...</p> : (
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900">
                  <th className="px-3 py-2.5">Medicine</th>
                  <th className="px-3 py-2.5">Expiry Date</th>
                  <th className="px-3 py-2.5 text-right">Days Left</th>
                  <th className="px-3 py-2.5 text-right">Qty</th>
                  <th className="px-3 py-2.5 text-right">Stock Value</th>
                  <th className="px-3 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredExp.map((b) => (
                  <tr key={b.id} className="border-b border-slate-100 dark:border-slate-800/70">
                    <td className="px-3 py-2.5">
                      <div className="font-medium">{b.medicine?.name}</div>
                      <div className="text-xs text-slate-500">{b.medicine?.category}</div>
                    </td>
                    <td className="px-3 py-2.5">{fmtDateOnly(b.expiryDate)}</td>
                    <td className={`px-3 py-2.5 text-right font-mono font-bold ${b.daysLeft < 0 ? 'text-rose-600' : b.daysLeft <= 30 ? 'text-orange-600' : 'text-amber-600'}`}>{b.daysLeft}d</td>
                    <td className="px-3 py-2.5 text-right font-mono">{b.quantity}</td>
                    <td className="px-3 py-2.5 text-right">{fmtCurrency(Number(b.stockValue))}</td>
                    <td className="px-3 py-2.5"><Badge tone={b.status === 'EXPIRED' || b.status === 'CRITICAL' ? 'rose' : 'amber'}>{fmtEnum(b.status)}</Badge></td>
                  </tr>
                ))}
                {filteredExp.length === 0 && <tr><td colSpan={6} className="px-3 py-8 text-center text-sm text-slate-400">No batches expiring within 120 days.</td></tr>}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {poItem && (
        <QuickModal title={`Create Reorder PO — ${poItem.name}`} onClose={() => setPoItem(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); createPoMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Supplier *</label>
              <SearchableSelect
                required
                value={poForm.supplierId}
                onChange={(v) => setPoForm({ ...poForm, supplierId: v })}
                options={suppliers.map((s: any) => ({ value: s.id, label: s.name, sublabel: s.phone ?? s.contact ?? undefined }))}
                placeholder="Select supplier..."
                searchPlaceholder="Search supplier..."
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Quantity *</label><Input required type="number" min={1} value={poForm.quantity} onChange={(e) => setPoForm({ ...poForm, quantity: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Unit Cost (৳) *</label><Input required type="number" step="0.01" min={0} value={poForm.unitCost} onChange={(e) => setPoForm({ ...poForm, unitCost: e.target.value })} /></div>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-900 p-2.5 text-xs flex justify-between">
              <span>Estimated PO Total</span>
              <strong>{fmtCurrency(Number(poForm.quantity || 0) * Number(poForm.unitCost || 0))}</strong>
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Notes</label><Input value={poForm.notes} onChange={(e) => setPoForm({ ...poForm, notes: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setPoItem(null)}>Cancel</Button>
              <Button type="submit" disabled={createPoMut.isPending}>{createPoMut.isPending ? 'Creating...' : 'Create Draft PO'}</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {adjustItem && (
        <QuickModal title={`Adjust Stock — ${adjustItem.name}`} onClose={() => setAdjustItem(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); adjustMut.mutate(); }}>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Quantity Change</label><Input required type="number" value={adjustForm.quantity} onChange={(e) => setAdjustForm({ ...adjustForm, quantity: e.target.value })} /></div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Notes</label><Input value={adjustForm.notes} onChange={(e) => setAdjustForm({ ...adjustForm, notes: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setAdjustItem(null)}>Cancel</Button>
              <Button type="submit" disabled={adjustMut.isPending}>Apply</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
